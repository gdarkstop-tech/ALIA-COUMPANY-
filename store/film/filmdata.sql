-- Local demo database only: the night visits of today move to the morning, and two of Dr. Mona's days are full.
begin;
update app.appointments set starts_at = starts_at + interval '7 hours 30 minutes', ends_at = ends_at + interval '7 hours 30 minutes' where status = 'CONFIRMED' and starts_at > now() - interval '30 minutes' and (starts_at at time zone 'Africa/Cairo') < date_trunc('day', now() at time zone 'Africa/Cairo') + interval '7 hours';
insert into app.appointments (reference, kind, provider_user_id, patient_id, booked_by_user_id, patient_display_name, provider_name_ar, provider_name_en, starts_at, ends_at, offering_id, status, price_piasters, respond_by, confirmed_at, payment_status, paid_at)
select 'BK-F11A00' || lpad(extract(day from d::date)::text, 2, '0'), 'DOCTOR_CLINIC', 'demo-provider-d1', a.patient_id, a.booked_by_user_id, a.patient_display_name, p.display_name_ar, p.display_name_en, (d || ' 17:00')::timestamp at time zone 'Africa/Cairo', (d || ' 21:00')::timestamp at time zone 'Africa/Cairo', (select o.id from app.doctor_offerings o where o.provider_user_id = 'demo-provider-d1' limit 1), 'CONFIRMED', 60000, now(), now(), 'PAID', now()
from (values ('2027-01-06'), ('2027-01-11'), ('2027-01-13')) v(d), app.provider_profiles p, lateral (select * from app.appointments x where x.booked_by_user_id like 'demo-reader-%' and not exists (select 1 from app.appointments y where y.patient_id = x.patient_id and y.slot && tstzrange((d || ' 17:00')::timestamp at time zone 'Africa/Cairo', (d || ' 21:00')::timestamp at time zone 'Africa/Cairo')) order by x.created_at, x.id limit 1) a where p.user_id = 'demo-provider-d1';
update app.provider_profiles set specialty = 'DERMATOLOGY' where user_id in ('demo-provider-d3', 'demo-provider-d5');
commit;
update app.home_care_regions set active = true where governorate in ('GIZA','CAIRO');
update app.appointments set status = 'COMPLETED', completed_at = now() where status = 'CONFIRMED' and starts_at < now();
update app.provider_coverage c set city = 'الدقي' from auth."user" u where u.id = c.provider_user_id and u.email = 'nurse.demo@demo.ghayarly.test' and c.city = 'Dokki';
