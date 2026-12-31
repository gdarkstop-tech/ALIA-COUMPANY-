-- "Today" is today in Cairo. This rule compared with the server's day (UTC), so between midnight and two or three in the morning
-- a wound first photographed that night could not be given an outcome: today was still "tomorrow", and yesterday was before the photo.
ALTER FUNCTION app.wound_case_outcome(uuid, text, date) SET timezone = 'Africa/Cairo';
