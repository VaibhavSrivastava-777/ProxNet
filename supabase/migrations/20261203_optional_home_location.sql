-- Home location is optional. The starter credit no longer requires it.
-- Starter credit (1) is granted once name, email, company, designation and photo are present.
-- Existing users keep their current balances.

CREATE OR REPLACE FUNCTION grant_initial_credits()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.initial_credits_granted = false AND
       NEW.full_name IS NOT NULL AND NEW.full_name != '' AND
       NEW.email IS NOT NULL AND NEW.email != '' AND
       NEW.company IS NOT NULL AND NEW.company != '' AND
       NEW.job_title IS NOT NULL AND NEW.job_title != '' AND
       NEW.profile_photo_url IS NOT NULL AND NEW.profile_photo_url != '' THEN

       NEW.wallet = NEW.wallet + 1;
       NEW.initial_credits_granted = true;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
