-- Triggers and stored procedures for Pelorus.
--
-- This file runs after 01-schema.sql and 02-seed.sql (the MySQL container runs
-- init/ in name order), so the sample data, which already has its own status
-- history, is loaded before the triggers exist and isn't logged twice.
--
-- Triggers
--   applications_log_first_status   AFTER INSERT ON Applications   first Status History row
--   applications_log_status_change  AFTER UPDATE ON Applications   a row for every status change
--   offers_mark_application         AFTER INSERT ON Offers         moves the application to 'Offer'
--   job_posting_check_*             BEFORE INSERT/UPDATE           salary_min <= salary_max
--   offers_check_*                  BEFORE INSERT/UPDATE           offer dates in order
--   coop_search_check_*             BEFORE INSERT/UPDATE           search ends after it starts
--
-- Procedures
--   delete_application(id)   deletes an application and every row that belongs to it
--   search_stats(search_id)  the dashboard counts for one co-op search, as one row
--
-- Validation triggers reject a row with SQLSTATE '45000' (MySQL error 1644);
-- the API turns that into a 422 with the trigger's message.

USE `pelorus`;

DROP TRIGGER IF EXISTS applications_log_first_status;
DROP TRIGGER IF EXISTS applications_log_status_change;
DROP TRIGGER IF EXISTS offers_mark_application;
DROP TRIGGER IF EXISTS job_posting_check_insert;
DROP TRIGGER IF EXISTS job_posting_check_update;
DROP TRIGGER IF EXISTS offers_check_insert;
DROP TRIGGER IF EXISTS offers_check_update;
DROP TRIGGER IF EXISTS coop_search_check_insert;
DROP TRIGGER IF EXISTS coop_search_check_update;
DROP PROCEDURE IF EXISTS delete_application;
DROP PROCEDURE IF EXISTS search_stats;

DELIMITER $$

-- Status history ---------------------------------------------------------------

-- The first history row: the day the student applied, at the current time of day.
CREATE TRIGGER applications_log_first_status
AFTER INSERT ON Applications
FOR EACH ROW
BEGIN
  INSERT INTO `Status History` (application_id, old_status, new_status, change_time)
  VALUES (NEW.application_id, NULL, NEW.application_status, TIMESTAMP(NEW.application_date, CURTIME()));
END$$

-- Every later status change, however it happens (the API, another trigger, or
-- an UPDATE typed into MySQL Workbench).
CREATE TRIGGER applications_log_status_change
AFTER UPDATE ON Applications
FOR EACH ROW
BEGIN
  IF NOT (OLD.application_status <=> NEW.application_status) THEN
    INSERT INTO `Status History` (application_id, old_status, new_status, change_time)
    VALUES (NEW.application_id, OLD.application_status, NEW.application_status, NOW());
  END IF;
END$$

-- Recording an offer moves its application to 'Offer'. That UPDATE fires
-- applications_log_status_change, so the change also lands in Status History.
CREATE TRIGGER offers_mark_application
AFTER INSERT ON Offers
FOR EACH ROW
BEGIN
  UPDATE Applications
  SET application_status = 'Offer'
  WHERE application_id = NEW.application_id AND application_status <> 'Offer';
END$$

-- Validation -------------------------------------------------------------------

CREATE TRIGGER job_posting_check_insert
BEFORE INSERT ON `Job Posting`
FOR EACH ROW
BEGIN
  IF NEW.salary_min > NEW.salary_max THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'salary_min must be less than or equal to salary_max';
  END IF;
END$$

CREATE TRIGGER job_posting_check_update
BEFORE UPDATE ON `Job Posting`
FOR EACH ROW
BEGIN
  IF NEW.salary_min > NEW.salary_max THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'salary_min must be less than or equal to salary_max';
  END IF;
END$$

CREATE TRIGGER offers_check_insert
BEFORE INSERT ON Offers
FOR EACH ROW
BEGIN
  IF DATE(NEW.decision_deadline) < NEW.offer_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The decision deadline can''t be before the offer date';
  END IF;
  IF NEW.end_date < NEW.start_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The end date can''t be before the start date';
  END IF;
END$$

CREATE TRIGGER offers_check_update
BEFORE UPDATE ON Offers
FOR EACH ROW
BEGIN
  IF DATE(NEW.decision_deadline) < NEW.offer_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The decision deadline can''t be before the offer date';
  END IF;
  IF NEW.end_date < NEW.start_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The end date can''t be before the start date';
  END IF;
END$$

CREATE TRIGGER coop_search_check_insert
BEFORE INSERT ON `Coop Search`
FOR EACH ROW
BEGIN
  IF NEW.search_end_date < NEW.search_start_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A co-op search can''t end before it starts';
  END IF;
END$$

CREATE TRIGGER coop_search_check_update
BEFORE UPDATE ON `Coop Search`
FOR EACH ROW
BEGIN
  IF NEW.search_end_date < NEW.search_start_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A co-op search can''t end before it starts';
  END IF;
END$$

-- Procedures -------------------------------------------------------------------

-- Interviews and Status History have no ON DELETE CASCADE, so the children go
-- first. The procedure doesn't start its own transaction: the API calls it
-- inside the request's transaction, so a failure rolls back every DELETE.
--   CALL delete_application(42);
CREATE PROCEDURE delete_application(IN p_application_id INT)
MODIFIES SQL DATA
BEGIN
  DELETE FROM Interviews WHERE application_id = p_application_id;
  DELETE FROM `Status History` WHERE application_id = p_application_id;
  DELETE FROM Application_Events WHERE application_id = p_application_id;
  DELETE FROM Offers WHERE application_id = p_application_id;
  DELETE FROM Applications WHERE application_id = p_application_id;
END$$

-- The dashboard counts for one co-op search, as a single row:
--   total                  applications in the search
--   now_*                  how many are at each status right now
--   reached_*              how many have ever been at each status (from Status History)
--   responded              how many have had any status change after applying
--   avg_days_to_response   average days from applying to that first change
--   interviewed            reached 'Interviewing' or has an interview on record
-- The API works out the rates from these.
--   CALL search_stats(1);
CREATE PROCEDURE search_stats(IN p_search_id INT)
READS SQL DATA
BEGIN
  SELECT
    COUNT(*) AS total,

    COUNT(CASE WHEN a.application_status = 'Applied' THEN 1 END) AS now_applied,
    COUNT(CASE WHEN a.application_status = 'Online Assessment' THEN 1 END) AS now_online_assessment,
    COUNT(CASE WHEN a.application_status = 'Interviewing' THEN 1 END) AS now_interviewing,
    COUNT(CASE WHEN a.application_status = 'Offer' THEN 1 END) AS now_offer,
    COUNT(CASE WHEN a.application_status = 'Rejected' THEN 1 END) AS now_rejected,

    COUNT(CASE WHEN EXISTS (SELECT 1 FROM `Status History` sh WHERE sh.application_id = a.application_id
                            AND sh.new_status = 'Online Assessment') THEN 1 END) AS reached_online_assessment,
    COUNT(CASE WHEN EXISTS (SELECT 1 FROM `Status History` sh WHERE sh.application_id = a.application_id
                            AND sh.new_status = 'Interviewing') THEN 1 END) AS reached_interviewing,
    COUNT(CASE WHEN EXISTS (SELECT 1 FROM `Status History` sh WHERE sh.application_id = a.application_id
                            AND sh.new_status = 'Offer') THEN 1 END) AS reached_offer,
    COUNT(CASE WHEN EXISTS (SELECT 1 FROM `Status History` sh WHERE sh.application_id = a.application_id
                            AND sh.new_status = 'Rejected') THEN 1 END) AS reached_rejected,

    COUNT(r.first_reply) AS responded,
    AVG(DATEDIFF(r.first_reply, a.application_date)) AS avg_days_to_response,

    COUNT(CASE WHEN EXISTS (SELECT 1 FROM `Status History` sh WHERE sh.application_id = a.application_id
                            AND sh.new_status = 'Interviewing')
                 OR EXISTS (SELECT 1 FROM Interviews i WHERE i.application_id = a.application_id)
               THEN 1 END) AS interviewed
  FROM Applications a
  LEFT JOIN (
    SELECT application_id, MIN(change_time) AS first_reply
    FROM `Status History`
    WHERE old_status IS NOT NULL
    GROUP BY application_id
  ) r ON r.application_id = a.application_id
  WHERE a.search_id = p_search_id;
END$$

DELIMITER ;
