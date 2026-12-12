# AGENT.md

## Project

StockFlow is an inventory and order management web application. It is a web technologies course project. Its main goal is to demonstrate a database that follows ACID: Atomicity, Consistency, Isolation, and Durability.

The full specification is in `StockFlow_Spec.md` at the project root. Read it before starting any task. If this file and the spec ever disagree, the spec wins.

## Stack

* Frontend: Next.js with Tailwind CSS, and shadcn/ui for interface components
* Backend: Python with FastAPI
* Database: PostgreSQL
* ORM: SQLAlchemy, with Alembic migrations
* Authentication: JWT
* Version control: Git and GitHub

## Installed Skills

The following skills are installed in this project. Use them for frontend and interface work only.

* `frontend-design` (from Anthropic): guidance for distinctive, intentional visual design. Use it when building or reshaping pages and layouts.
* `impeccable`: design quality skill. Use it to polish and review the interface once a page works.
* `emil-design-eng`, `animate`, and `review-animations` (from Emil Kowalski): interface engineering and animation skills. Use them for small, purposeful motion and to review animations that already exist.
* `shadcn/ui`: the component library for this project. Build forms, tables, dialogs, buttons, and cards from its components instead of writing custom ones.

How to use the skills:

* They apply to the frontend phase only. They must never influence database design, transaction logic, locking, constraints, or any ACID related code.
* Interface choices stay plain and minimal. Clarity and usability come before decoration.
* Animation is subtle and optional. It must never hide, delay, or replace feedback about a request. Buttons that start an action are still disabled while the request runs. Error messages, especially insufficient stock errors, appear immediately and clearly.
* Respect the reduced motion setting of the user.
* If a skill suggests something that goes beyond the spec, such as a new page, a new feature, or a heavy library, do not do it. The spec decides what is built. The skills decide how the interface looks and feels.

## Priorities

1. ACID correctness of all order and stock logic.
2. The core features in the spec working end to end.
3. Simplicity. This is version 1 and it is intentionally small.
4. Visual polish, using the installed skills.

When a decision conflicts with ACID, ACID wins.

## ACID Rules (Never Break These)

* Atomicity: every stock change and every order change happens inside one database transaction. Either all of it is saved or none of it is.
* Consistency: the database must refuse invalid data by itself. Check constraints, foreign keys, and unique rules are mandatory, not optional. Stock can never go below zero.
* Isolation: use PostgreSQL Read Committed with explicit row level locks. Lock inventory rows in ascending product id order. Lock the order row before inventory rows. Merge duplicate products in an order before processing. Keep transactions short.
* Durability: report success only after the commit has completed. Keep no in memory copy of stock or order data. Never turn off PostgreSQL durability settings.

## Code Rules

* The service layer owns all transactions. Route handlers never commit or roll back.
* Money is always a fixed precision decimal, never a float.
* The server calculates prices and totals. Never trust totals or prices sent by the client.
* Unit price on an order item is a snapshot taken at the time of ordering.
* Products and orders are never hard deleted. Deleting a product means deactivating it.
* All timestamps are stored in UTC.
* Validate all input on the server, whatever the frontend does.
* Use SQLAlchemy with bound parameters. Never build queries by joining user text into strings.
* Errors use one consistent JSON shape. Insufficient stock returns a 409 and lists the short products with requested and available quantities.
* Never expose stack traces or database messages to the user.

## Security Rules

* Never commit secrets, passwords, or tokens. Everything sensitive comes from environment variables.
* Commit a sample environment file with empty placeholders only.
* Passwords are stored only as secure hashes.
* All routes except login and health require a valid token.

## Scope Rules

* Build only what the spec describes. Do not add features, pages, tables, or libraries that are not listed.
* The only interface libraries allowed are Tailwind CSS and shadcn/ui, plus whatever the installed skills require. Add shadcn/ui components only when a page needs them.
* Out of scope for version 1: payment gateways, AI forecasting, complex accounting, multi warehouse, staff permissions, reports and export, stock movement log, duplicate submission protection.
* If something is unclear, pick the simplest option that respects the ACID rules and write the assumption in the README.
* Sample data must be clearly labelled as sample data. Do not invent real looking business data.

## Workflow

How to work, every time:

* Build ONE feature at a time. Show a short plan and wait for my OK before writing any code.
* After building, run lint and build, then tell me how to test it.
* Commit only after I say it works. Use messages like "feat: add product CRUD".

Order of work. Stop at each checkpoint and verify before moving on:

1. Database migrations with all constraints. Checkpoint: constraint tests pass directly against the database.
2. Backend base: configuration, sessions, error format, health route, authentication, admin seed.
3. Products and inventory with transactions.
4. Orders: place, list, view, complete, cancel, with the locking rules above.
5. Dashboard endpoint.
6. Remaining ACID and durability tests.
7. Frontend: login, products, orders, dashboard. Use shadcn/ui components and the installed design skills in this phase. Add motion last and keep it minimal.
8. README, cleanup, and rehearsal of the ACID demonstration.

The backend and its ACID tests come before the interface. Each numbered step is split into single features, and each feature follows the plan, build, lint and build, test, then commit routine above.

## Testing Rules

* Tests run against a real PostgreSQL database, never a fake one.
* Every ACID test in Section 14 of the spec must exist and pass.
* Include the simultaneous order test for the last unit of stock. Exactly one order must succeed.
* Before saying a task is finished, run the relevant tests and report the results honestly.

## Working Style

* Make small, focused changes. Explain what changed and why in a few lines.
* Do not rewrite files that are unrelated to the task.
* If a request would break an ACID rule or leave the spec, say so and ask before proceeding.
* Keep code readable and simple. Prefer clear names over clever tricks.
* Do not use dashes of any kind in documentation and written text you produce. Use commas, colons, or full stops instead.
