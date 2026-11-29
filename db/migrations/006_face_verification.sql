-- =====================================================================
-- Exercise 9: face verification.
-- =====================================================================

-- The face model we use (OpenCV SFace) gives 128 numbers per face, not 512,
-- so the column is changed to match. An embedding from one model cannot be
-- compared with another model's, so any earlier rows are removed and those
-- people simply enrol again.
delete from face_enrolments;
alter table face_enrolments drop column if exists embedding;
alter table face_enrolments add column embedding vector(128) not null;

-- When the selfie of a punch was checked. It stays empty while the punch is
-- waiting for the face service, which is how the retry job finds work to do:
-- a punch is saved first and scored afterwards, so clocking in never
-- depends on the face service being up.
alter table punches add column if not exists face_checked_at timestamptz;

create index if not exists punches_face_unchecked_idx
  on punches (server_time)
  where selfie_path is not null and face_checked_at is null;
