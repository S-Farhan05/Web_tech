
# StockFlow: Inventory and Order Management System

StockFlow is a Version 1 inventory and order management web application built to demonstrate **ACID** database guarantees (Atomicity, Consistency, Isolation, and Durability) in PostgreSQL.

## Stack and Structure

* **Backend**: Python, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL, PyJWT, bcrypt (`backend/`)
* **Frontend**: Next.js 16 (App Router, TypeScript), Tailwind CSS 4, shadcn/ui (`frontend/`)
* **Database**: PostgreSQL 16 via Docker Compose with a persistent named volume (`compose.yaml`)

## Environment Configuration

Two sample environment files with empty placeholders are committed: `backend/.env.example` and `frontend/.env.example`. Never commit real `.env` files.

1. Copy `backend/.env.example` to `backend/.env` and fill in your values:
   * `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` (use `5433` if local PostgreSQL already uses `5432`)
   * `DATABASE_URL` (for example `postgresql+psycopg://USER:PASSWORD@localhost:5433/stockflow`)
   * `TEST_DATABASE_URL` (for example `postgresql+psycopg://USER:PASSWORD@localhost:5433/stockflow_test`)
   * `JWT_SECRET`, `JWT_EXPIRE_MINUTES`
   * `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME`
   * `CORS_ORIGIN` (`http://localhost:3000`)
   * `DEFAULT_PAGE_SIZE` (`20`)
2. Copy `frontend/.env.example` to `frontend/.env`, set `NEXT_PUBLIC_API_URL` (`http://localhost:8000`), and optionally set `NEXT_PUBLIC_DEMO_EMAIL` and `NEXT_PUBLIC_DEMO_PASSWORD` so `/login` prefills and displays demo credentials for grading.

## Database Setup and Migrations

Start PostgreSQL with persistent storage (`stockflow` and `stockflow_test` databases are initialized automatically on first boot):

```powershell
docker compose up -d --wait
```

Create and activate the backend virtual environment, install dependencies, and apply Alembic migrations:

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
cd backend
alembic upgrade head
```

## Seeding the Database

Create the initial administrator account using credentials from `backend/.env` (idempotent):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.seed
```

To also load clearly labelled `[Sample]` categories (4 categories), products (12 items including `SAMPLE_003` with 1 unit of stock for concurrency testing), and orders (8 orders across completed, pending, and cancelled states):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.seed --sample-data
```

## Running the Application

Start the backend API from `backend`:

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload
```

Start the frontend from `frontend`:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser and sign in with the administrator credentials configured in `backend/.env`.

## Running Tests, Lint, and Build

Backend lint and full PostgreSQL ACID test suite (48 tests running against `TEST_DATABASE_URL`):

```powershell
cd backend
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\pytest.exe -v
```

Frontend lint and production build:

```powershell
cd frontend
npm run lint
npm run build
```

## Manual Database Backup and Restore

Create a plain SQL backup from the running PostgreSQL container:

```powershell
docker exec stockflow_db pg_dump -U stockflow -d stockflow > stockflow_backup.sql
```

Restore from a backup into an empty `stockflow` database:

```powershell
Get-Content stockflow_backup.sql | docker exec -i stockflow_db psql -U stockflow -d stockflow
```

## ACID Verification Results

All tests below run against real PostgreSQL (`stockflow_test`) with `READ COMMITTED` isolation and explicit row level locks (`SELECT ... FOR UPDATE`), `fsync=on`, and `synchronous_commit=on`:

* **Atomicity (`test_products.py`, `test_orders.py`, `test_order_acid.py`)**:
  * Placing an order with 3 products where the 3rd lacks stock returns HTTP 409 and leaves zero order rows, zero order item rows, and unchanged inventory.
  * Simulated crash mid `place_order` after flush rolls back the order, order items, and stock deductions.
  * Creating a product with a duplicate SKU (or simulated mid transaction failure) leaves neither a product row nor an inventory row.
  * Simulated crash mid `cancel_order` after flush leaves the order `pending` and inventory unchanged.
* **Consistency (`test_db_constraints.py`, `test_consistency_and_durability.py`)**:
  * Direct SQL writes bypassing the API are rejected by PostgreSQL for negative `quantity_on_hand`, zero `order_items.quantity`, invalid `orders.status`, mismatched `line_total`, missing product foreign keys, duplicate `(order_id, product_id)` pairs, and `ON DELETE RESTRICT` violations.
  * Across mixed order placements, completions, cancellations, stock adjustments, and rejections, every `orders.total_amount` equals the sum of its `order_items.line_total` and all stock remains non negative.
  * Updating a product price leaves existing orders' `unit_price`, `line_total`, and `total_amount` snapshots intact.
* **Isolation (`test_order_acid.py`)**:
  * 2 concurrent orders for 1 remaining unit: 1 succeeds and 1 receives `InsufficientStockError` (409), final stock `0`.
  * 15 concurrent orders for 10 units: 10 succeed and 5 fail with 409, final stock `0`.
  * 2 simultaneous `cancel_order` requests on one pending order: 1 succeeds and 1 receives 409, restoring stock once.
  * 10 concurrent orders listing products in opposite order (`[A, B]` vs `[B, A]`): all 10 succeed with zero deadlocks because inventory rows are always locked in ascending `product_id` order.
  * Simultaneous `cancel_order` and `complete_order` on one pending order: 1 wins by locking the `orders` row first and the other receives 409.
* **Durability (`test_consistency_and_durability.py` and live container restart check)**:
  * AST verification confirms routes never call `commit` or `rollback`, while every state changing service commits before returning.
  * Committed orders and deducted stock survive fresh FastAPI and SQLAlchemy engine instances as well as a full `docker compose restart db` container restart (`ORD000001` and reduced stock verified after restart).

## Live Class Demonstration Guide (Section 14.5)

1. Seed sample data (`python -m app.seed --sample-data`) so `[Sample] Limited Demo Unit` (`SAMPLE_003`) has `quantity_on_hand = 1`.
2. Show **Isolation** by opening two browser tabs on `/orders/new` (or running `pytest tests/test_order_acid.py -k last_unit`) and ordering `SAMPLE_003` simultaneously: one succeeds and one returns 409 insufficient stock, leaving `0` in stock.
3. Show **Consistency** by running `pytest tests/test_db_constraints.py -k negative_stock` (or executing `UPDATE inventory SET quantity_on_hand = -1` in `psql`), showing PostgreSQL directly rejects negative stock via `ck_inventory_quantity_non_negative`.

## Documented Assumptions

* **Schema timestamps**: Followed the exact per table columns listed in Sections 7.1 through 7.6 (`inventory` has `updated_at`; `order_items` has no timestamp columns; `users` and `categories` have `created_at`).
* **Order number format**: Generated atomically from the PostgreSQL `orders` ID sequence as `ORD000001` inside the insert transaction so concurrent orders never collide.
* **Money and string limits**: Used `NUMERIC(12, 2)` for money columns and standard field lengths (`sku` 64, `name` 200, `category` 120, `email` 255, `contact` 255).
* **Product reactivation and stock adjustment**: `PUT /api/products/{id}` allows editing metadata and reactivating `is_active`; manual stock adjustments work on existing products while inactive products cannot be ordered.
* **Categories and pagination**: `GET /api/categories` returns all categories unpaginated for form pickers; `GET /api/products` and `GET /api/orders` are paginated using `DEFAULT_PAGE_SIZE`.
* **Dashboard list limits**: `GET /api/dashboard/summary` returns the 5 most recent orders and all active low stock products.
* **Error shape and logout**: Errors return `{"code", "message", "details"}`; Version 1 logout clears stored JWT state on the frontend and redirects to `/login`.
