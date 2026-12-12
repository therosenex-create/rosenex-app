-- Role tests for 0010_employee_documents.sql. One transaction, rolled back.
begin;

create or replace function pg_temp.as_user(uid uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_owner() returns void language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

do $$
declare
  adm uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); pm uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); cust uuid := gen_random_uuid();
  cert uuid := gen_random_uuid(); iddoc uuid := gen_random_uuid(); form uuid := gen_random_uuid();
  repl uuid := gen_random_uuid(); n int; failed boolean; path text;
begin
  insert into auth.users (id, email) values
    (adm,'adm10@test'), (fin,'fin10@test'), (pm,'pm10@test'), (e1,'e110@test'), (e2,'e210@test'), (cust,'cust10@test');
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  update public.profiles set role = 'admin', full_name = 'Admin' where id = adm;
  update public.profiles set role = 'finance', full_name = 'Finance' where id = fin;
  update public.profiles set role = 'project_manager', full_name = 'Pat Manager' where id = pm;
  update public.profiles set role = 'employee', full_name = 'Crew One' where id = e1;
  update public.profiles set role = 'employee', full_name = 'Crew Two' where id = e2;

  perform pg_temp.as_user(e1);
  insert into public.employee_documents (id, owner_id, category, name, file_name, expires_on)
    values (cert, e1, 'Certification', 'OSHA 30', 'osha-30.pdf', current_date + 20) returning storage_path into path;
  perform pg_temp.check(path = e1::text || '/' || cert::text || '/osha-30.pdf', 'the file path is the owner, the document, and the file name');
  insert into storage.objects (bucket_id, name, owner) values ('employee-docs', path, e1);
  insert into public.employee_documents (id, owner_id, category, name, file_name, document_number)
    values (iddoc, e1, 'Identification', 'Driver license', 'license.jpg', 'D1234567');
  insert into public.employee_documents (id, owner_id, category, name, issuer, file_name)
    values (form, e1, 'Form', 'Emergency contact', 'Rosenex', 'form.pdf');

  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name) values (e2, 'Certification', 'Not mine', 'x.pdf');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an employee cannot file a document for someone else');

  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name, document_number)
      values (e1, 'Identification', 'Social security card', 'ssn.jpg', '123-45-6789');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a Social Security number is refused');

  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name, status)
      values (e1, 'Form', 'Already accepted', 'x.pdf', 'Accepted');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an employee cannot mark their own document accepted');

  failed := false;
  begin
    update public.employee_documents set name = 'Changed' where id = cert;
    get diagnostics n = row_count;
    failed := n = 0;
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an employee cannot edit a document in place');
  perform set_config('crew.trusted_doc', 'on', true);
  failed := false;
  begin
    update public.employee_documents set name = 'Changed' where id = cert;
    get diagnostics n = row_count;
    failed := n = 0;
  exception when others then failed := true; end;
  perform set_config('crew.trusted_doc', 'off', true);
  perform pg_temp.check(failed, 'setting the review flag does not let the employee edit the file');

  failed := false;
  begin
    delete from public.employee_documents where id = cert;
    get diagnostics n = row_count;
    failed := n = 0;
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an employee cannot delete a document');

  failed := false;
  begin
    insert into storage.objects (bucket_id, name, owner) values ('employee-docs', e2::text || '/' || cert::text || '/stolen.pdf', e1);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an employee cannot upload into someone else''s folder');

  perform pg_temp.as_user(e2);
  select count(*) into n from public.employee_documents where owner_id = e1;
  perform pg_temp.check(n = 0, 'a coworker cannot see the documents');
  select count(*) into n from storage.objects where bucket_id = 'employee-docs' and name like e1::text || '/%';
  perform pg_temp.check(n = 0, 'a coworker cannot open the file');

  perform pg_temp.as_user(pm);
  select count(*) into n from public.employee_documents where id = cert;
  perform pg_temp.check(n = 1, 'a project manager can see a certification');
  select count(*) into n from public.employee_documents where id = iddoc;
  perform pg_temp.check(n = 0, 'a project manager cannot see identification');
  select count(*) into n from storage.objects where name = e1::text || '/' || cert::text || '/osha-30.pdf';
  perform pg_temp.check(n = 1, 'a project manager can open the certification file');
  failed := false;
  begin perform public.review_employee_document(iddoc, 'Accepted', null); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a project manager cannot accept identification');
  perform public.review_employee_document(cert, 'Needs replacement', 'The card is cut off');
  perform pg_temp.as_owner();
  select count(*) into n from public.employee_documents where id = cert and status = 'Needs replacement';
  perform pg_temp.check(n = 1, 'the project manager can ask for a new copy of a certification');

  perform pg_temp.as_user(e1);
  insert into public.employee_documents (id, owner_id, category, name, file_name, replaces_id)
    values (repl, e1, 'Certification', 'OSHA 30 replacement', 'osha-30-new.pdf', cert);
  perform pg_temp.as_user(pm);
  perform public.review_employee_document(repl, 'Accepted', null);
  perform pg_temp.as_owner();
  select count(*) into n from public.employee_documents where id = cert and status = 'Withdrawn';
  perform pg_temp.check(n = 1, 'accepting a replacement withdraws the earlier file and keeps it');
  select count(*) into n from public.employee_documents where id = repl and status = 'Accepted';
  perform pg_temp.check(n = 1, 'the replacement is the accepted copy');

  perform pg_temp.as_user(fin);
  select count(*) into n from public.employee_documents where id = iddoc;
  perform pg_temp.check(n = 1, 'finance can see identification');
  perform public.review_employee_document(iddoc, 'Accepted', null);
  perform pg_temp.as_owner();
  select count(*) into n from public.employee_documents where id = iddoc and status = 'Accepted' and reviewed_by = fin;
  perform pg_temp.check(n = 1, 'finance accepts identification');

  perform pg_temp.as_user(cust);
  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name) values (cust, 'Form', 'Customer file', 'x.pdf');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a customer cannot upload an employee document');
  select count(*) into n from public.employee_documents;
  perform pg_temp.check(n = 0, 'a customer cannot read employee documents');

  perform pg_temp.as_user(adm, 'aal2');
  perform public.deactivate_employee(e1, current_date);
  perform pg_temp.as_user(e1);
  perform pg_temp.check(public.my_access() = 'former', 'the person is a former employee');
  select count(*) into n from public.employee_documents where id in (repl, iddoc, form);
  perform pg_temp.check(n = 3, 'a former employee still sees their own documents');
  select count(*) into n from storage.objects where name = e1::text || '/' || cert::text || '/osha-30.pdf';
  perform pg_temp.check(n = 1, 'a former employee can still open their file');
  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name) values (e1, 'Form', 'After leaving', 'later.pdf');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a former employee cannot upload a new document');

  perform pg_temp.as_user(adm, 'aal2');
  perform public.disable_account(e1);
  perform pg_temp.as_user(e1);
  select count(*) into n from public.employee_documents where owner_id = e1;
  perform pg_temp.check(n = 0, 'a disabled account cannot open documents');

  perform pg_temp.as_owner();
  select count(*) into n from public.audit_log where table_name = 'employee_documents' and action = 'create';
  perform pg_temp.check(n >= 1, 'uploads are written to the audit log');

  raise notice 'ALL CREW DOCUMENT TESTS PASSED';
end $$;

rollback;
