ALTER TABLE `event` ADD `billing` text DEFAULT 'monthly' NOT NULL CONSTRAINT "event_billing_check" CHECK ("billing" in ('monthly','annual'));
