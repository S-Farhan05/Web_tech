# StockFlow: Inventory and Order Management System

## Full Specification, Version 1

## 1. About This Document

This document is the complete specification for StockFlow, a web based inventory and order management system. It is written to be handed to an AI coding assistant (Gemini Antigravity) that will build the project. It describes what to build, the rules the system must follow, and how to prove it works. It contains no code on purpose. The assistant chooses the implementation, but must stay inside the rules written here.

The main goal of this project is to demonstrate a database that follows **ACID**: **Atomicity, Consistency, Isolation, and Durability**. Every other feature exists to give ACID something real to protect. When any decision conflicts with ACID, ACID wins.

Priority order for every decision:

1. ACID correctness of the database and the order and stock logic.
2. The core features in Section 4 working end to end.
3. Simplicity. Version 1 is intentionally small.
4. Visual polish.

## 2. Rules for the AI Assistant

1. Build only what this document describes. Do not add features, pages, tables, or libraries that are not listed. If something is unclear, choose the simplest option that respects the ACID rules and write the assumption in the project README.
2. Every change to stock quantity, and every change to an order, must happen inside a single database transaction that follows Section 8.
3. Database constraints are mandatory. Do not rely on application checks alone. The database itself must refuse invalid data.
4. Money is stored as fixed precision decimal values, never as floating point numbers.
5. The service layer owns transactions. API route handlers never commit or roll back on their own.
6. The API only reports success after the transaction has committed.
7. No secrets, passwords, or tokens are written into the repository. Everything sensitive comes from environment variables.
8. Sample data, if any, must be clearly labelled as sample data and must exist only to make the demo work.
9. Build in the order given in Section 16 and stop at each checkpoint to verify before moving on.

## 3. Project Summary

StockFlow lets a business manage products, watch stock levels, and process customer orders from one dashboard. An administrator logs in, manages products and their stock, creates orders for customers, and tracks those orders through their lifecycle.

The ACID demonstration lives in order processing. Placing an order creates the order, records its items, and deducts stock as one indivisible unit. Cancelling a pending order marks it cancelled and restores stock as one indivisible unit. Two people placing orders at the same moment must never be able to buy stock that does not exist.

## 4. Scope of Version 1

### 4.1 Must Have

1. Administrator login and logout using JWT authentication.
2. Dashboard with summary figures and a low stock list.
3. Product management: create, view, edit, search, filter, and deactivate.
4. Inventory tracking: one stock quantity per product, adjustable by the administrator.
5. Order creation with multiple products and quantities, automatic total calculation, and automatic stock deduction.
6. Order status tracking with three statuses: pending, completed, cancelled.
7. Order cancellation with automatic stock restoration.
8. Order history with a detail view per order.
9. Low stock alerts.
10. ACID compliant transactions for all order and stock operations, with a test plan that proves each of the four properties (Section 14).

### 4.2 Deferred to MVP and Production

Sales reports and analytics beyond the simple totals on the dashboard, multiple staff accounts and role permissions, advanced search and filtering, report export, an audit log of stock movements, duplicate submission protection, and production hardening. These are listed in Section 18 and must not be built in version 1.

### 4.3 Out of Scope

Online payment gateways, AI based forecasting, complex accounting, multi warehouse management, and a separate customer facing storefront.

## 5. Users and Access

Version 1 has one working role: **administrator**. The users table includes a role field so that a staff role can be added later, but version 1 does not need to give staff different permissions.

Rules:

* Every API route except login and the health check requires a valid token.
* The first administrator account is created by a seed step that reads its email and password from environment variables. There is no public registration page.
* Passwords are stored only as secure hashes, never in plain text.

## 6. Architecture and Technology

### 6.1 Stack

* Frontend: Next.js with Tailwind CSS.
* Backend: Python with FastAPI.
* Database: PostgreSQL.
* ORM: SQLAlchemy.
* Schema management: database migrations (Alembic is recommended), so that every constraint in Section 7 is created by the migration and not left to chance.
* Authentication: JWT.
* Version control: Git and GitHub.

### 6.2 Layers

1. Frontend: pages, forms, and calls to the API. It never talks to the database.
2. API layer (FastAPI routes): reads requests, checks authentication, validates input shape, calls a service, returns the response.
3. Service layer: all business logic and all transaction boundaries. This is where ACID is implemented.
4. Data layer (SQLAlchemy models and sessions): table definitions and database access.
5. PostgreSQL: the final authority that enforces constraints and guarantees durability.

### 6.3 Configuration

All of the following come from environment variables: database connection address, JWT secret, token lifetime, initial administrator email and password, and the allowed frontend origin. A sample environment file with empty placeholder values is committed. The real one is not.

### 6.4 Time

All timestamps are stored in UTC with timezone information and displayed in the browser in local time.

## 7. Data Model

Six tables. All primary keys are integers generated by the database. All tables have a created timestamp. Tables that change also have an updated timestamp.

### 7.1 users

* id.
* email: required, unique, stored in lowercase.
* password_hash: required.
* full_name: required.
* role: required, limited to a fixed set (administrator, staff).
* is_active: required, true by default.
* created_at.

### 7.2 categories

* id.
* name: required, unique.
* created_at.

### 7.3 products

* id.
* sku: required, unique. A short human entered code for the product.
* name: required.
* description: optional text.
* category_id: required, references categories.
* price: required fixed precision decimal with two decimal places. Must be zero or greater.
* low_stock_threshold: required whole number, zero or greater. A product is low on stock when its quantity is at or below this number.
* is_active: required, true by default. Inactive products are hidden from normal lists and cannot be added to new orders, but remain in history.
* created_at, updated_at.

### 7.4 inventory

One row per product, exactly one to one with products.

* product_id: primary key and also a reference to products.
* quantity_on_hand: required whole number. **A database check constraint must enforce that it is never below zero.**
* updated_at.

### 7.5 orders

* id.
* order_number: required, unique, human readable. Generated from the order's database id with a fixed prefix so that two simultaneous orders can never receive the same number.
* customer_name: required.
* customer_contact: optional free text (phone or email).
* status: required, limited by a check constraint to pending, completed, or cancelled. New orders start as pending.
* total_amount: required fixed precision decimal, zero or greater.
* created_by: required, references users.
* created_at, updated_at.
* completed_at: empty until completed.
* cancelled_at: empty until cancelled.

### 7.6 order_items

* id.
* order_id: required, references orders.
* product_id: required, references products.
* quantity: required whole number, **check constraint: greater than zero**.
* unit_price: required fixed precision decimal. This is a snapshot of the product price at the moment the order was placed, so later price changes never alter old orders.
* line_total: required fixed precision decimal. A check constraint enforces that it equals quantity multiplied by unit_price.
* A product may appear only once per order (unique pair of order_id and product_id).

### 7.7 Relationships and Deletion Rules

* A category has many products. A product has exactly one inventory row.
* An order has many order items. Each order item points to one product.
* Foreign keys use restrict behaviour. Nothing cascades silently.
* Products, orders, and order items are never hard deleted in version 1. "Delete product" means setting is_active to false. This keeps order history intact and keeps the database consistent.

### 7.8 Indexes

Indexes on product name, product category, order status, order creation time, and the foreign key columns in order_items. The unique constraints on sku, email, category name, and order_number also provide indexes.

## 8. ACID Design

This section is the core of the project. It states exactly how each property is achieved, where it is enforced, and how it is verified.

### 8.1 Transaction Rules

1. Each state changing API request opens one database transaction in the service layer, does all of its reads and writes inside it, and ends with either one commit or one rollback.
2. If any step raises an error, the whole transaction is rolled back. No partial result is ever saved.
3. A request never splits one logical operation across several transactions.
4. Reads that decide a write (stock levels, order status, prices) happen inside the same transaction as the write and under the locks described in 8.4.
5. The response reports success only after the commit has returned successfully.

### 8.2 Atomicity

**Meaning here:** an operation either happens completely or not at all.

Where it applies:

* **Place order:** creating the order row, creating all order item rows, deducting stock for every item, and computing the total are one transaction. If the third item in an order has insufficient stock, the order row, the first two items, and the first two stock deductions all disappear.
* **Cancel order:** marking the order cancelled and restoring stock for every item are one transaction.
* **Create product:** creating the product row and its inventory row (with the initial quantity) are one transaction. A product must never exist without an inventory row.
* **Stock adjustment:** reading the quantity, validating the result, and writing the new quantity are one transaction.

How it is enforced: the transaction rules in 8.1, with rollback on any error, including unexpected errors and constraint violations.

### 8.3 Consistency

**Meaning here:** the database moves from one valid state to another valid state, and never stores data that breaks the rules.

Rules the database itself enforces:

* Stock quantity can never be negative (check constraint on inventory).
* Order item quantity must be greater than zero (check constraint).
* Order status must be one of the three allowed values (check constraint).
* line_total must equal quantity multiplied by unit_price (check constraint).
* Prices and totals cannot be negative (check constraints).
* Every order item points to an existing order and an existing product (foreign keys).
* SKU, email, category name, and order number are unique.
* An order cannot contain the same product twice.

Rules the transaction enforces:

* An order's total_amount equals the sum of its items' line totals. The total is calculated by the server inside the transaction, never trusted from the client.
* Unit prices come from the product row read inside the transaction, never from the client.
* Status changes follow the allowed transitions in Section 9.
* Only active products can be ordered.

The key point for the project report: even if a bug in the application tried to write a negative stock value, the database would reject it. The application checks give friendly error messages. The database constraints are the final guarantee.

### 8.4 Isolation

**Meaning here:** transactions running at the same time must not interfere with each other. Two customers must never both buy the last unit.

Approach:

* Use PostgreSQL at its default Read Committed isolation level, combined with **explicit row level locks** on the rows that matter.
* When placing an order, the transaction locks the inventory row of every product in the order before checking or changing quantities. A second transaction that wants the same product waits until the first has committed or rolled back, then reads the updated quantity and makes its decision from that.
* When cancelling or completing an order, the transaction locks the order row first, then checks the status. This stops two simultaneous cancellations from restoring stock twice.
* When adjusting stock manually, the transaction locks the inventory row first.

Deadlock prevention rules:

1. Combine duplicate products in an order into a single line before processing.
2. Always lock inventory rows in ascending order of product id, regardless of the order the customer listed them.
3. When a transaction needs both an order row and inventory rows, it locks the order row first, then inventory rows in ascending product id order.
4. Keep transactions short. No waiting on the user, no slow external calls, inside a transaction.

Alternative for the future: Serializable isolation with automatic retry. It is not used in version 1 because explicit locks are easier to explain and demonstrate.

### 8.5 Durability

**Meaning here:** once the system tells the user an operation succeeded, the result survives crashes and restarts.

* The application never reports success before the database commit completes.
* PostgreSQL's write ahead log provides durability for committed transactions. Version 1 must not turn off durability related PostgreSQL settings for speed.
* Database data lives on persistent storage (a managed PostgreSQL service, or a local database with a persistent volume if run in containers). Data must not live only in application memory or a throwaway container filesystem.
* The application keeps no in memory cache of stock or order data that could disagree with the database.
* Backups are a production concern (Section 18). Version 1 documents how to take a manual backup in the README.

### 8.6 Transaction Plans, Operation by Operation

Each plan lists the steps in order. All steps are inside one transaction unless stated otherwise.

**Place order**

1. Validate the request shape: customer name present, at least one item, every quantity a whole number greater than zero.
2. Merge duplicate products into single lines.
3. Sort lines by product id ascending.
4. For each line, lock the product's inventory row and read the product (price, active flag).
5. Check every product exists and is active. If not, roll back with an error naming the product.
6. Check every product has enough stock. If any does not, roll back and report which products are short and by how much. Nothing is saved.
7. Create the order row with status pending.
8. Create each order item with the unit price snapshot and line total.
9. Deduct each quantity from inventory.
10. Set the order total to the sum of line totals and assign the order number.
11. Commit. Return the full order.

**Cancel order**

1. Lock the order row.
2. If status is not pending, roll back with an error. Completed and already cancelled orders cannot be cancelled in version 1.
3. Lock the inventory rows for the order's products in ascending product id order.
4. Add each item quantity back to inventory.
5. Set status to cancelled and record the cancellation time.
6. Commit.

**Complete order**

1. Lock the order row.
2. If status is not pending, roll back with an error.
3. Set status to completed and record the completion time. Stock was already deducted when the order was placed, so inventory does not change.
4. Commit.

**Create product**

1. Validate fields and that the SKU and category are acceptable.
2. Create the product row.
3. Create the inventory row with the initial quantity (zero or greater).
4. Commit. A duplicate SKU makes the whole thing roll back.

**Adjust stock**

1. Lock the inventory row.
2. Add the adjustment (positive or negative whole number) to the current quantity.
3. If the result would be below zero, roll back with an error.
4. Save and commit.

**Edit or deactivate product**

Single row update inside a transaction. Deactivation does not change stock and does not affect existing orders.

## 9. Business Rules

### 9.1 Order Lifecycle

* Start state: pending (set when the order is placed, stock already deducted).
* Pending to completed: the administrator marks the order completed.
* Pending to cancelled: the administrator cancels the order and stock is restored.
* Completed and cancelled are final. No other transitions are allowed in version 1.

### 9.2 Stock Rules

* Stock is deducted at the moment an order is placed, not when it is completed. This reserves the stock and prevents overselling.
* Stock is restored only by cancelling a pending order or by a manual positive adjustment.
* Stock can never go below zero by any route.

### 9.3 Low Stock

A product is low on stock when quantity_on_hand is less than or equal to its low_stock_threshold. Inactive products are not shown in low stock alerts.

### 9.4 Dashboard Figures

* Total number of active products.
* Total units in stock across active products.
* Number of pending orders.
* Number of completed orders.
* Number of low stock products, with the list of those products and their quantities.
* Total sales amount, calculated as the sum of total_amount over completed orders only.
* The most recent orders.

## 10. API Specification

All routes live under a common /api prefix, exchange JSON, and require a bearer token unless stated. Lists are paginated, with the default page size defined in one place in the configuration.

### 10.1 System

* GET /api/health: no authentication. Confirms the API and database connection are working.

### 10.2 Authentication

* POST /api/auth/login: no authentication. Input: email and password. Output: access token and basic user details. Wrong credentials return an authentication error without saying which part was wrong.
* GET /api/auth/me: returns the current user.

### 10.3 Categories

* GET /api/categories: list all categories.
* POST /api/categories: create a category. Duplicate names are rejected.

### 10.4 Products

* GET /api/products: list products with their current stock. Supports text search on name and SKU, filter by category, a low stock only filter, an option to include inactive products, and pagination.
* GET /api/products/{id}: one product with its stock.
* POST /api/products: create a product and its inventory row. Input includes sku, name, description, category, price, low stock threshold, and initial quantity. Transaction plan in 8.6.
* PUT /api/products/{id}: edit product details. Does not change stock.
* DELETE /api/products/{id}: deactivates the product (sets is_active to false). Does not remove data.
* POST /api/products/{id}/stock_adjustment: input is a whole number that may be positive or negative. Output is the new quantity. Rejected if the result would be below zero.

### 10.5 Orders

* GET /api/orders: list orders, newest first. Supports filter by status, search by order number or customer name, and pagination.
* GET /api/orders/{id}: one order with all items, prices, totals, and timestamps.
* POST /api/orders: place an order. Input: customer name, optional contact, and a list of product and quantity pairs. Output: the created order. Transaction plan in 8.6.
* POST /api/orders/{id}/complete: mark a pending order completed.
* POST /api/orders/{id}/cancel: cancel a pending order and restore stock.

### 10.6 Dashboard

* GET /api/dashboard/summary: returns every figure listed in 9.4.

## 11. Frontend Specification

Built with Next.js and Tailwind CSS. Plain, neutral, readable styling. Responsive so it is usable on a laptop and a phone. All data comes from the API.

### 11.1 Pages

1. **Login:** email and password. On success, go to the dashboard. Shows a clear error on failure.
2. **Dashboard:** summary cards for the figures in 9.4, a low stock list, and a recent orders list.
3. **Products:** table of products with SKU, name, category, price, stock, and a visible low stock marker. Search box, category filter, low stock toggle. Buttons to add a product, edit a product, adjust stock, and deactivate a product (with a confirmation step).
4. **Add or edit product:** a simple form with validation messages. The add form includes the initial quantity. Categories can be picked from a list, with a way to add a new category.
5. **Orders:** table of orders with order number, customer, status, total, and date. Filter by status and search.
6. **New order:** enter customer name and optional contact, add product lines (product picker, quantity), see an estimated total that updates as lines change, and submit. The estimate is for convenience only. The real total comes from the server.
7. **Order detail:** items, quantities, unit prices, line totals, total, status, and timestamps. Complete and Cancel buttons appear only for pending orders, each with a confirmation step.

### 11.2 Behaviour Requirements

* Pages other than login redirect to login when there is no valid token.
* Every server error is shown to the user in plain language. In particular, an insufficient stock error lists which products are short and by how much, and leaves the form filled in so the user can fix it.
* Buttons that trigger an action are disabled while the request is running, so a double click does not send two requests.
* Every list has loading, empty, and error states.
* After a successful order, cancellation, completion, or stock adjustment, the screen shows the fresh values from the server.

## 12. Authentication and Security

* Login returns a JWT with an expiry time taken from configuration.
* Every protected route verifies the token and that the user is active.
* Passwords are hashed with a strong, standard password hashing method.
* Version 1 may keep the token in browser storage. Moving it to a secure cookie is a production task (Section 18).
* The API only accepts requests from the configured frontend origin.
* Input is validated on the server for type, length, and range, regardless of what the frontend does.
* Database access goes through SQLAlchemy with bound parameters. No building queries by joining user text into strings.
* Error messages for the user never expose internal details such as stack traces or database messages.

## 13. Validation and Error Handling

### 13.1 Validation Rules

* Quantities and stock adjustments are whole numbers. Order quantities are greater than zero.
* Prices have at most two decimal places and are zero or greater.
* SKU, product name, customer name, and category name cannot be empty or only spaces.
* Text fields have sensible maximum lengths defined once in the models.

### 13.2 Error Response Shape

Every error returns the same JSON structure with a short machine readable code and a human readable message. Insufficient stock errors also include a list of the affected products with the requested and available quantities.

### 13.3 Status Meanings

* 400 or 422: invalid input.
* 401: missing or invalid token, or wrong login.
* 404: record not found.
* 409: conflict with current state. Used for insufficient stock, duplicate SKU, duplicate category name, and illegal order status changes.
* 500: unexpected failure. The transaction has already been rolled back, and the user sees a generic message.

## 14. ACID Verification Plan

These checks prove the four properties and are the evidence for the assignment. Build them as automated tests where possible and keep a short written record of the results in the README. Tests run against a real PostgreSQL database, not a fake one, because locking and constraints are the point.

### 14.1 Atomicity Tests

1. Place an order with three products where the third has too little stock. Expected: the request fails, no order row exists, no order items exist, and the stock of all three products is unchanged.
2. Force a failure in the middle of placing an order (for example, simulate an error after stock for the first product is deducted). Expected: everything is rolled back.
3. Create a product with a duplicate SKU. Expected: no product row and no inventory row remain.
4. Cancel an order and force a failure after the status change but before stock restoration. Expected: the order is still pending and stock is unchanged.

### 14.2 Consistency Tests

1. Try to write a negative stock quantity directly to the database, bypassing the API. Expected: the database rejects it.
2. Try to insert an order item with quantity zero, an invalid status, or a mismatched line total directly into the database. Expected: rejected each time.
3. Try to insert an order item pointing to a product that does not exist. Expected: rejected by the foreign key.
4. After a series of orders and cancellations, verify that for every order the total equals the sum of its line totals, and that no stock quantity is negative.
5. Verify that a price change on a product does not change the totals of existing orders.

### 14.3 Isolation Tests

1. A product has a stock of one unit. Send two order requests for that unit at the same moment. Expected: exactly one succeeds, the other fails with an insufficient stock error, and final stock is zero.
2. A product has a stock of ten units. Send many simultaneous orders for one unit each. Expected: the number of successful orders equals the starting stock, and final stock is never negative.
3. Send two simultaneous cancel requests for the same pending order. Expected: exactly one succeeds, stock is restored exactly once.
4. Send simultaneous orders that list the same two products in opposite order. Expected: both complete or fail cleanly, with no deadlock error reaching the user.
5. Send a cancel request and a complete request for the same pending order at the same moment. Expected: exactly one succeeds and the other receives a conflict error.

### 14.4 Durability Tests

1. Place an order, then restart the backend. Expected: the order and the reduced stock are still there.
2. Place an order, then restart the database service. Expected: the data is still there.
3. Confirm by reading the code path that the success response is returned only after the commit step.

### 14.5 Demonstration for the Class

Prepare a short demonstration: run the two simultaneous orders for the last unit and show that one succeeds and one is refused, then show the database constraint rejecting a negative stock write. These two moments explain Isolation and Consistency better than any description.

## 15. Project Structure Guidance

Two top level folders in one repository: one for the backend and one for the frontend.

Backend, organised by responsibility:

* Configuration and environment loading.
* Database session and connection handling.
* Models: one per table in Section 7.
* Schemas: request and response shapes.
* Services: products, orders, inventory, dashboard, authentication. All transaction logic lives here.
* Routes: thin layer that calls services.
* Migrations folder.
* Seed step for the administrator and clearly labelled sample data.
* Tests folder, containing the ACID tests from Section 14.

Frontend, organised by page: login, dashboard, products, orders, plus shared components and a small API client module that attaches the token and handles errors in one place.

A README at the root covering: what the project is, how to configure environment variables, how to set up the database and run migrations, how to run the seed step, how to start the backend and frontend, how to run the tests, how to take a manual database backup, and the written ACID results.

## 16. Build Order

Build in these phases. Stop at each checkpoint and confirm before moving on. The backend and its ACID tests come before the interface, because the database behaviour is the grade.

1. **Database foundation.** Create the migrations for all six tables with every constraint, unique rule, foreign key, and index from Section 7. Checkpoint: constraint tests from 14.2 pass directly against the database.
2. **Backend base.** Configuration, database sessions, error format, health route, authentication, administrator seed. Checkpoint: login works and protected routes reject missing tokens.
3. **Products and inventory.** Categories, product creation with inventory, editing, deactivation, search, filter, stock adjustment, all following Section 8.6. Checkpoint: atomicity test 14.1 number 3 passes.
4. **Orders.** Place, list, view, complete, cancel, with the locking order from Section 8.4. Checkpoint: all of 14.1 and 14.3 pass.
5. **Dashboard endpoint.** Checkpoint: figures match the data in the database.
6. **Remaining ACID tests and durability checks.** Checkpoint: every item in Section 14 passes and is recorded.
7. **Frontend.** Login, then products, then orders, then dashboard, following Section 11. Checkpoint: a full flow works in the browser, including the insufficient stock message.
8. **Finish.** README, sample data, cleaning up, and a rehearsal of the Section 14.5 demonstration.

## 17. Definition of Done for Version 1

* Every must have feature in Section 4.1 works in the browser.
* Every ACID test in Section 14 passes against a real PostgreSQL database.
* No code path changes stock or order status outside a transaction that follows Section 8.
* All database constraints in Section 7 exist in the migrations.
* No secrets are committed.
* The README lets another person set up and run the project.
* The demonstration in Section 14.5 can be performed live.

## 18. Roadmap After Version 1

### 18.1 MVP

* Staff accounts with role based permissions.
* Stock movement log, so every change to stock is recorded with who and why. This is also a strong audit trail for ACID.
* Duplicate submission protection for order creation.
* Sales reports and charts, and export of reports.
* Advanced search, sorting, and filtering.
* Ability to edit a pending order.

### 18.2 Production Quality

* Move the token into a secure cookie, add rate limiting on login, and tighten security headers.
* Automated backups with a tested restore process, and monitoring.
* Database connection pooling tuned for load, and query performance review as data grows.
* Evaluate Serializable isolation with retries as an alternative to explicit locks.
* Automated testing and checks on every push through a continuous integration pipeline.
* Structured logging and error tracking.

## 19. Advantages and Disadvantages, Summary

These feed the separate assignment documents and are listed here so the spec stays complete.

Advantages: centralised product and stock records, less manual record keeping, accurate stock tracking, easier order processing, protection against overselling, and trustworthy data because of ACID transactions.

Disadvantages: needs an internet connection, setup and configuration take time, the database needs maintenance and backups, performance may need tuning with a very large number of records, and users need basic training.
