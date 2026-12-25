-- One-off for the test link: its database was seeded before the demo texts became Arabic. Touches demo rows only (is_demo),
-- and only where the old text is still there, so running it again changes nothing.
begin;
update app.provider_profiles set subspecialty = 'الجروح المزمنة', current_affiliation = 'عيادة تجريبية' where is_demo and display_name_en = 'Dr. Mona El-Sherif' and subspecialty = 'Chronic wounds' and current_affiliation = 'Demo Clinic Heliopolis';
update app.provider_profiles set current_affiliation = 'مركز أوعية تجريبي' where is_demo and display_name_en = 'Dr. Omar Radwan' and current_affiliation = 'Demo Vascular Center';
update app.provider_profiles set current_affiliation = 'عيادة سكر تجريبية' where is_demo and display_name_en = 'Dr. Laila Mansour' and current_affiliation = 'Demo Diabetes Clinic';
update app.provider_profiles set current_affiliation = 'وحدة تجميل تجريبية' where is_demo and display_name_en = 'Dr. Hossam Abdallah' and current_affiliation = 'Demo Reconstructive Unit';
update app.provider_profiles set current_affiliation = 'عيادة مسنين تجريبية' where is_demo and display_name_en = 'Dr. Sara Fouad' and current_affiliation = 'Demo Elderly Care Practice';
update app.provider_profiles set current_affiliation = 'عيادة باطنة تجريبية' where is_demo and display_name_en = 'Dr. Youssef Kamel' and current_affiliation = 'Demo Internal Medicine';
update app.provider_profiles set current_affiliation = 'تمريض منزلي تجريبي', skills = array['العناية بالجروح','العلامات الحيوية'] where is_demo and display_name_en = 'Amal Yehia' and current_affiliation = 'Demo Home Nursing' and skills = array['Wound care','Vital signs'];
update app.provider_profiles set current_affiliation = 'تمريض منزلي تجريبي', skills = array['رعاية كبار السن'] where is_demo and display_name_en = 'Mahmoud Said' and current_affiliation = 'Demo Home Nursing' and skills = array['Elderly care'];
update app.provider_profiles set current_affiliation = 'فريق تمريض تجريبي', skills = array['رعاية مرضى السكر'] where is_demo and display_name_en = 'Rania Adel' and current_affiliation = 'Demo Nursing Team' and skills = array['Diabetic care'];
update app.provider_profiles set subspecialty = 'الجروح والقدم السكري', current_affiliation = 'مركز جراحة تجريبي' where is_demo and display_name_en = 'Dr. Ahmed Fathy' and subspecialty = 'Wound care & diabetic foot' and current_affiliation = 'Demo Surgical Center';
update app.provider_profiles set current_affiliation = 'تمريض منزلي تجريبي', skills = array['العناية بالجروح','العلامات الحيوية','رعاية مرضى السكر'] where is_demo and display_name_en = 'Mariam Adel' and current_affiliation = 'Demo Home Nursing' and skills = array['Wound care','Vital signs','Diabetic care'];
update app.provider_profiles set current_affiliation = 'مستشفى تجريبي' where is_demo and display_name_en = 'Dr. Karim Nabil' and current_affiliation = 'Demo General Hospital';
update app.provider_credentials c set issuer = 'جهة تجريبية غير حقيقية' from app.provider_profiles p where p.user_id = c.provider_user_id and p.is_demo and c.issuer = 'Synthetic Demo Authority';
update app.patient_health_entries e set title = 'بنسلين', note = 'طفح جلدي' from app.patients p where p.id = e.patient_id and p.is_demo and e.title = 'Penicillin' and e.note is not distinct from 'Rash (self-reported)';
update app.patient_health_entries e set title = 'سكر من النوع الثاني', note = 'منذ ٢٠١٥' from app.patients p where p.id = e.patient_id and p.is_demo and e.title = 'Type 2 diabetes' and e.note is not distinct from 'Since 2015';
update app.patient_health_entries e set title = 'ميتفورمين', note = '٥٠٠ مجم مرتين يوميًا' from app.patients p where p.id = e.patient_id and p.is_demo and e.title = 'Metformin' and e.note is not distinct from '500 mg twice daily (as reported)';
update app.patient_health_entries e set title = 'ارتفاع ضغط الدم' from app.patients p where p.id = e.patient_id and p.is_demo and e.title = 'Hypertension' and e.note is not distinct from null;
update app.patients set emergency_contact_name = 'خالد (تجريبي)', emergency_contact_relation = 'أخ' where is_demo and emergency_contact_name = 'Khaled (demo)' and emergency_contact_relation = 'Brother';
commit;
