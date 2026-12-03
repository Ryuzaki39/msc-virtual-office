ALTER TABLE assessment_attempt ADD COLUMN respondent_email TEXT;
--> statement-breakpoint
ALTER TABLE assessment_attempt ADD COLUMN respondent_name TEXT;
--> statement-breakpoint
ALTER TABLE assessment_attempt ADD COLUMN company TEXT CHECK (company IN ('MSC', 'HIS', 'MCC', 'MPP'));
