-- ADR 0042: a bonus is a line of its own in a clinician's earnings. A new enum value cannot be used in the transaction that adds it.
ALTER TYPE app.ledger_entry_type ADD VALUE IF NOT EXISTS 'BONUS';
