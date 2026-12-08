-- Owner-approved 2026-12-08 ("yes"). Lets Recall remember each card's last rating (1 I forgot, 2 Almost, 3 Got it, 4 Too easy).
ALTER TABLE recall_cards ADD COLUMN IF NOT EXISTS last_rating SMALLINT NULL;
COMMENT ON COLUMN recall_cards.last_rating IS 'Last Recall rating given: 1 I forgot, 2 Almost, 3 Got it, 4 Too easy';
