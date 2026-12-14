# StockFlow Project Report: Inventory and Order Management System

## 1. Executive Summary

StockFlow is a full stack inventory and order management web application built as a Web Technologies course project. Its primary objective is to demonstrate real **ACID** compliance (**Atomicity**, **Consistency**, **Isolation**, and **Durability**) in a relational database under concurrent workloads, validation failures, and server restarts.

Rather than relying on application memory or client side checks, StockFlow places PostgreSQL constraints and explicit service layer transactions at the center of every inventory and order workflow.

## 2. Project Scope (Version 1)

### Included Features

1. **Administrator Authentication**: JWT bearer authentication with `bcrypt` password hashing, active user verification on every protected endpoint, and a login screen with environment driven demo credential prefill for instructor evaluation.
2. **Dashboard Summary**: Real time database totals for completed sales amount, active products count, total units in stock, pending orders count, completed orders count, low stock alert count and list, and the 5 most recent orders.
3. **Category and Product Management**: Create categories, create products paired atomically with a one to one inventory row, edit product metadata without altering stock, search by SKU or name, filter by category or low stock status, toggle inactive visibility, and perform soft deactivation (`is_active = false`) to preserve order history.
4. **Inventory Control**: One stock quantity row per product with positive or negative integer adjustments protected by row level locks and database check constraints preventing negative stock.
5. **Order Lifecycle**: Create multi item orders with server side price snapshots and total calculation, automatically deduct stock on placement, view order history with status filter and search, view detailed line items and local formatted UTC timestamps, complete pending orders, and cancel pending orders with automatic stock restoration.
6. **ACID Verification and Live Demo Page (`/acid`)**: Dedicated documentation and live concurrency test view enabling an instructor to fire two simultaneous order requests for a single remaining unit directly from the browser.
7. **Idempotent Database Seeding**: Administrator account seeding plus an explicit sample data option creating 4 `[Sample]` categories, 12 `[Sample]` products, and 8 `[Sample]` orders across `completed`, `pending`, and `cancelled` states.

### Out of Scope for Version 1

* Online payment gateways and invoicing integrations
* Multi warehouse stock allocation and transfers
* Multiple staff permission levels and role management
* Sales analytics charts, CSV or PDF report exports, and stock movement audit logs
* Duplicate submission idempotency keys and a public customer storefront

## 3. Technology Stack

* **Frontend**: Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS 4, and shadcn/ui components (`Button`, `Card`, `Table`, `Badge`, `Dialog`, `AlertDialog`, `Select`, `Alert`, `Input`, `Textarea`, `Label`, `Skeleton`).
* **Backend**: Python 3.13, FastAPI, Uvicorn, Pydantic Settings, PyJWT, and `bcrypt`.
* **ORM and Migrations**: SQLAlchemy 2 (`READ COMMITTED` isolation, parameterized queries) and Alembic migrations.
* **Database**: PostgreSQL (Neon managed PostgreSQL for cloud deployment; PostgreSQL 16 via Docker Compose with a persistent volume for local development and automated testing).
* **Testing and Quality**: Pytest and HTTPX running against real PostgreSQL, Ruff for backend linting, and ESLint plus Next.js production builds for frontend verification.
* **Cloud Hosting**: Vercel for the Next.js frontend, Render for the FastAPI backend, Neon for PostgreSQL, and UptimeRobot for `/openapi.json` keepalive pings.

## 4. Database Schema and Integrity Rules

StockFlow uses six PostgreSQL tables with integer primary keys, UTC `TIMESTAMPTZ` timestamps, `NUMERIC(12, 2)` fixed precision decimal money columns, and `ON DELETE RESTRICT` foreign keys:

1. **`users`**: Stores `email` (unique, lowercase), `password_hash`, `full_name`, `role` (`ck_users_role` allowing `administrator` or `staff`), `is_active`, and `created_at`.
2. **`categories`**: Stores unique `name` and `created_at`.
3. **`products`**: Stores unique `sku`, `name`, optional `description`, `category_id`, `price` (`price >= 0`), `low_stock_threshold` (`low_stock_threshold >= 0`), `is_active`, `created_at`, and `updated_at`, indexed by `name` and `category_id`.
4. **`inventory`**: One to one with `products` via `product_id` (both primary key and foreign key), `quantity_on_hand` protected by `ck_inventory_quantity_non_negative` (`quantity_on_hand >= 0`), and `updated_at`.
5. **`orders`**: Stores unique `order_number` (`ORD000001` generated from the PostgreSQL sequence), `customer_name`, optional `customer_contact`, `status` (`ck_orders_status` allowing `pending`, `completed`, or `cancelled`), `total_amount` (`total_amount >= 0`), `created_by`, `created_at`, `updated_at`, `completed_at`, and `cancelled_at`, indexed by `status` and `created_at`.
6. **`order_items`**: Stores `order_id`, `product_id`, `quantity` (`quantity > 0`), `unit_price` (`unit_price >= 0`), and `line_total` (`line_total >= 0` and `line_total = quantity * unit_price`), plus unique constraint `uq_order_items_order_product` so a product appears at most once per order.

## 5. How ACID Is Followed

All transaction boundaries live strictly in `backend/app/services/`. FastAPI route handlers never call `commit` or `rollback`.

### Atomicity (All or Nothing)

* **How it is implemented**: Every state changing operation (`create_product`, `update_product`, `deactivate_product`, `adjust_stock`, `place_order`, `complete_order`, `cancel_order`) runs inside a single SQLAlchemy transaction with `try`, `db.commit()`, and `except: db.rollback()`.
* **Where it protects data**:
  * Creating a product inserts both the `products` row and its `inventory` row together; a duplicate SKU or simulated mid transaction error rolls back both rows.
  * Placing an order inserts the `orders` row, creates all `order_items` rows, and deducts `inventory` for every item in one transaction; if the third item has insufficient stock or an error occurs mid way, no order row, no item rows, and no stock deductions remain.
  * Cancelling an order restores inventory for all line items and marks the order `cancelled` together; any failure leaves the order `pending` and stock unchanged.

### Consistency (Only Valid States Allowed)

* **Database level enforcement**: PostgreSQL check constraints (`ck_inventory_quantity_non_negative`, `ck_order_items_quantity_positive`, `ck_order_items_line_total_exact`, `ck_orders_status`, `ck_products_price_non_negative`), unique constraints (`sku`, `email`, `category name`, `order_number`, `(order_id, product_id)`), and `ON DELETE RESTRICT` foreign keys ensure invalid data is rejected even if a query bypasses the API.
* **Application level enforcement**: Prices come strictly from `products.price` inside the transaction (never from the client), `order_items.unit_price` captures a snapshot at ordering time so later price edits never alter historical orders, `orders.total_amount` is computed by the server from decimal line totals, inactive products cannot be ordered, and orders transition only from `pending` to `completed` or `cancelled`.

### Isolation (Concurrency Without Overselling or Deadlocks)

* **Row level locking on Read Committed**: PostgreSQL runs at `READ COMMITTED` paired with explicit `SELECT ... FOR UPDATE` (`with_for_update()`) row locks.
* **Deadlock prevention rules**:
  1. `place_order` merges duplicate `product_id` lines into one combined quantity before locking.
  2. `place_order` and `cancel_order` always lock `inventory` rows in ascending `product_id` order regardless of the order items were submitted.
  3. `complete_order` and `cancel_order` lock the `orders` row first (`SELECT ... FOR UPDATE`), verify `status == 'pending'`, and only then lock `inventory` rows in ascending `product_id` order.
  4. Transactions stay short with no user waits or external network calls inside the lock window.
* **Proven concurrent outcomes**: When two customers request the last unit at the exact same millisecond, the second transaction blocks on the locked `inventory` row until the first commits, then reads `0` available units and fails cleanly with HTTP `409` (`insufficient_stock`). Simultaneous cancel requests or simultaneous cancel and complete requests serialize on the `orders` row lock so stock can never be restored twice.

### Durability (Committed Results Survive Failures)

* **Commit before response**: Every service commits to PostgreSQL before returning data to the route handler, verified across routes and services by automated AST inspection.
* **No stale application cache**: No in memory copy of stock or order records is kept; every read queries PostgreSQL directly.
* **PostgreSQL write ahead log**: `fsync` and `synchronous_commit` remain enabled (`on`), and persistence was verified both across fresh FastAPI and SQLAlchemy engine instances and across a live PostgreSQL Docker container restart (`docker compose restart db`).

### Automated Verification

All 48 tests in `backend/tests/` run against a real PostgreSQL test database (`stockflow_test`) and pass:
* `test_db_constraints.py`: 6 direct SQL constraint tests
* `test_order_acid.py`: 7 crash rollback, concurrency race, double cancel, and deadlock avoidance tests
* `test_consistency_and_durability.py`: mixed invariant checks, price snapshot preservation, AST transaction boundary check, PostgreSQL durability settings check, and fresh engine persistence test
* `test_auth.py`, `test_categories.py`, `test_products.py`, `test_orders.py`, `test_dashboard.py`, `test_seed.py`, `test_health_and_errors.py`: 31 functional and error format tests

## 6. Advantages and Disadvantages

### Advantages

1. **Zero overselling under concurrency**: Explicit `SELECT ... FOR UPDATE` locks prevent race conditions on popular or low stock items.
2. **Database guaranteed integrity**: Check constraints, unique indexes, and `RESTRICT` foreign keys block invalid states at the PostgreSQL engine level, not only in frontend or API code.
3. **Immutable financial history**: Unit price snapshots and soft deactivation (`is_active = false`) ensure historical orders and completed sales totals remain accurate when catalog items change or retire.
4. **Exact decimal arithmetic**: Fixed precision `NUMERIC(12, 2)` money fields eliminate floating point rounding errors in prices, line totals, and sales sums.
5. **Clear separation of concerns**: Thin FastAPI routes, dedicated service layer transaction boundaries, and reusable shadcn/ui frontend components make the codebase straightforward to inspect, test, and maintain.

### Disadvantages

1. **Network and database dependency**: All operations require live connectivity to the backend and PostgreSQL database; there is no offline mode.
2. **Contention on hot single items**: Explicit row level locking serializes concurrent orders for the same SKU; under extreme throughput on one product, queued requests wait briefly for the lock to release.
3. **Operational setup and backups**: Deploying across Vercel, Render, and Neon requires coordinated environment variables (`CORS_ORIGIN`, `DATABASE_URL`, `NEXT_PUBLIC_API_URL`) and regular manual `pg_dump` backups for disaster recovery.
4. **Free tier cold starts**: Free hosting tiers spin down when idle (Render after 15 minutes, Neon after 5 minutes), requiring a lightweight keepalive monitor on `/openapi.json` during live demonstrations.
5. **Minimal Version 1 feature set**: Features such as role based staff permissions, stock movement audit trails, and duplicate submission tokens are intentionally deferred to future versions.
