-- ============================================================
-- Run in SQL Editor -> New query -> Run (safe to run again)
-- "New product" tick in the admin product form. Ticked products
-- are shown first on the home page (newest date added first).
-- Every existing product starts as not new.
-- ============================================================

alter table products add column if not exists is_new boolean not null default false;
