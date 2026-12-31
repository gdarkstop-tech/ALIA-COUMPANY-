-- "الباقة الذهبية": the names agree with the word they stand next to everywhere in the app.
UPDATE app.billing_plans SET name_ar = 'الفضية' WHERE code = 'SILVER' AND name_ar = 'فضي';
UPDATE app.billing_plans SET name_ar = 'الذهبية' WHERE code = 'GOLD' AND name_ar = 'ذهبي';
UPDATE app.billing_plans SET name_ar = 'البلاتينية' WHERE code = 'PLATINUM' AND name_ar = 'بلاتيني';
