-- A row and the row it points at always belong to the same business.
--
-- RLS checked the row's business_id and, separately, access to its parent (assignment,
-- project, worker, expense type), but never that both were the same business; foreign
-- keys only checked that the parent exists. A login in two businesses (an owner of A who
-- is a munshi in B) could tag a row with A while pointing it at B's assignment: the
-- attendance wage guard would treat him as the owner, and B's phones would disagree on
-- the balance. Composite foreign keys make such a row impossible to store.
--
-- The app always copies business_id from the parent, so honest writes are unaffected.
-- Live had no mismatched rows when this was written; NOT VALID + VALIDATE keeps the
-- write lock short.

alter table worker add constraint worker_business_id_key unique (business_id, id);
alter table project add constraint project_business_id_key unique (business_id, id);
alter table assignment add constraint assignment_business_id_key unique (business_id, id);
alter table expense_category add constraint expense_category_business_id_key unique (business_id, id);

alter table assignment
  add constraint assignment_worker_same_business foreign key (business_id, worker_id)
    references worker (business_id, id) not valid,
  add constraint assignment_project_same_business foreign key (business_id, project_id)
    references project (business_id, id) not valid;
alter table attendance
  add constraint attendance_assignment_same_business foreign key (business_id, assignment_id)
    references assignment (business_id, id) not valid;
alter table ledger_entry
  add constraint ledger_entry_assignment_same_business foreign key (business_id, assignment_id)
    references assignment (business_id, id) not valid;
alter table settlement
  add constraint settlement_assignment_same_business foreign key (business_id, assignment_id)
    references assignment (business_id, id) not valid;
alter table project_expense
  add constraint project_expense_project_same_business foreign key (business_id, project_id)
    references project (business_id, id) not valid,
  add constraint project_expense_category_same_business foreign key (business_id, category_id)
    references expense_category (business_id, id) not valid;

alter table assignment validate constraint assignment_worker_same_business;
alter table assignment validate constraint assignment_project_same_business;
alter table attendance validate constraint attendance_assignment_same_business;
alter table ledger_entry validate constraint ledger_entry_assignment_same_business;
alter table settlement validate constraint settlement_assignment_same_business;
alter table project_expense validate constraint project_expense_project_same_business;
alter table project_expense validate constraint project_expense_category_same_business;
