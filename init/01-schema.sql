CREATE DATABASE  IF NOT EXISTS `pelorus` /*!40100 DEFAULT CHARACTER SET utf8mb3 */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `pelorus`;
-- MySQL dump 10.13  Distrib 8.0.46, for macos15 (arm64)
--
-- Host: localhost    Database: pelorus
-- ------------------------------------------------------
-- Server version	8.0.46
-- Edited: removed `mydb`. prefix from foreign key references

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `Application_Events`
--

DROP TABLE IF EXISTS `Application_Events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Application_Events` (
  `event_id` int NOT NULL,
  `application_id` int NOT NULL,
  `event_type` varchar(45) DEFAULT NULL,
  `event_date` datetime DEFAULT NULL,
  `event_status` varchar(45) DEFAULT NULL,
  `event_notes` text,
  PRIMARY KEY (`event_id`),
  KEY `application_id` (`application_id`),
  CONSTRAINT `application_events_ibfk_1` FOREIGN KEY (`application_id`) REFERENCES `Applications` (`application_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Applications`
--

DROP TABLE IF EXISTS `Applications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Applications` (
  `application_id` int NOT NULL,
  `posting_id` int NOT NULL,
  `application_date` date NOT NULL,
  `application_status` varchar(45) NOT NULL,
  `search_id` int NOT NULL,
  PRIMARY KEY (`application_id`),
  UNIQUE KEY `application_id_UNIQUE` (`application_id`),
  KEY `posting_id_idx` (`posting_id`),
  KEY `search_id_idx` (`search_id`),
  CONSTRAINT `posting_id` FOREIGN KEY (`posting_id`) REFERENCES `Job Posting` (`posting_id`),
  CONSTRAINT `search_id` FOREIGN KEY (`search_id`) REFERENCES `Coop Search` (`search_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Company`
--

DROP TABLE IF EXISTS `Company`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Company` (
  `company_id` int NOT NULL,
  `company_name` varchar(100) NOT NULL,
  `industry` varchar(45) NOT NULL,
  `company_website` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`company_id`),
  UNIQUE KEY `company_id_UNIQUE` (`company_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Coop Search`
--

DROP TABLE IF EXISTS `Coop Search`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Coop Search` (
  `search_id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `coop_number` int NOT NULL,
  `search_type` varchar(45) NOT NULL,
  `search_start_date` date NOT NULL,
  `search_status` varchar(45) NOT NULL,
  `search_end_date` date DEFAULT NULL,
  PRIMARY KEY (`search_id`),
  KEY `user_id_idx` (`user_id`),
  CONSTRAINT `user_id` FOREIGN KEY (`user_id`) REFERENCES `User` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Interviews`
--

DROP TABLE IF EXISTS `Interviews`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Interviews` (
  `interview_id` int NOT NULL,
  `application_id` int NOT NULL,
  `interview_date` date NOT NULL,
  `interview_time` time NOT NULL,
  `interview_notes` longtext,
  `interview_status` varchar(45) DEFAULT NULL,
  `interview_round` int DEFAULT NULL,
  `interview_type` varchar(45) DEFAULT NULL,
  `interview_result` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`interview_id`),
  KEY `applicatoin_id_idx` (`application_id`),
  CONSTRAINT `applicatoin_id` FOREIGN KEY (`application_id`) REFERENCES `Applications` (`application_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Job Posting`
--

DROP TABLE IF EXISTS `Job Posting`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Job Posting` (
  `posting_id` int NOT NULL,
  `company_id` int NOT NULL,
  `platform_id` int NOT NULL,
  `job_title` varchar(300) NOT NULL,
  `job_description` longtext NOT NULL,
  `date_posted` date NOT NULL,
  `location` varchar(100) DEFAULT NULL,
  `salary_min` decimal(12,2) NOT NULL,
  `salary_max` decimal(12,2) NOT NULL,
  `employment_type` varchar(45) NOT NULL,
  `qualification` text,
  `posting_url` varchar(500) NOT NULL,
  `salary_unit` varchar(45) NOT NULL COMMENT 'hourly, monthly, etc...',
  `job_duration` varchar(45) NOT NULL,
  `coop_type` varchar(45) NOT NULL,
  `work_arrangement` varchar(45) NOT NULL,
  PRIMARY KEY (`posting_id`),
  KEY `company_id_idx` (`company_id`),
  KEY `platform_id_idx` (`platform_id`),
  CONSTRAINT `company_id` FOREIGN KEY (`company_id`) REFERENCES `Company` (`company_id`),
  CONSTRAINT `platform_id` FOREIGN KEY (`platform_id`) REFERENCES `Platform` (`platform_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Job Skills`
--

DROP TABLE IF EXISTS `Job Skills`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Job Skills` (
  `posting_id` int NOT NULL,
  `skill_id` int NOT NULL,
  `requirement_type` varchar(45) NOT NULL,
  `minimum_proficiency` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`posting_id`,`skill_id`),
  KEY `fk_job_skills_skill_idx` (`skill_id`),
  CONSTRAINT `fk_job_skills_posting` FOREIGN KEY (`posting_id`) REFERENCES `Job Posting` (`posting_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_job_skills_skill` FOREIGN KEY (`skill_id`) REFERENCES `Skills` (`skill_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Offers`
--

DROP TABLE IF EXISTS `Offers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Offers` (
  `offer_id` int NOT NULL AUTO_INCREMENT,
  `offer_date` date NOT NULL,
  `decision_deadline` datetime NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `offer_status` varchar(45) DEFAULT NULL,
  `offer_notes` text,
  `application_id` int NOT NULL,
  PRIMARY KEY (`offer_id`),
  KEY `application_id` (`application_id`),
  CONSTRAINT `offers_ibfk_1` FOREIGN KEY (`application_id`) REFERENCES `Applications` (`application_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Platform`
--

DROP TABLE IF EXISTS `Platform`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Platform` (
  `platform_id` int NOT NULL,
  `platform_name` varchar(50) NOT NULL,
  `platform_website` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`platform_id`),
  UNIQUE KEY `platform_id_UNIQUE` (`platform_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Skills`
--

DROP TABLE IF EXISTS `Skills`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Skills` (
  `skill_id` int NOT NULL AUTO_INCREMENT,
  `skill_name` varchar(45) NOT NULL,
  `skill_category` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`skill_id`),
  UNIQUE KEY `skill_name_UNIQUE` (`skill_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Status History`
--

DROP TABLE IF EXISTS `Status History`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Status History` (
  `history_id` int NOT NULL AUTO_INCREMENT,
  `application_id` int NOT NULL,
  `old_status` varchar(45) DEFAULT NULL,
  `new_status` varchar(45) NOT NULL,
  `change_time` datetime NOT NULL,
  PRIMARY KEY (`history_id`),
  KEY `application_id_idx` (`application_id`),
  CONSTRAINT `application_id` FOREIGN KEY (`application_id`) REFERENCES `Applications` (`application_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `User`
--

DROP TABLE IF EXISTS `User`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `User` (
  `user_id` int NOT NULL AUTO_INCREMENT,
  `first_name` varchar(100) NOT NULL,
  `last_name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `major` varchar(45) DEFAULT NULL,
  `graduation_year` int DEFAULT NULL,
  `degree_level` varchar(45) DEFAULT NULL,
  `school` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `user_id_UNIQUE` (`user_id`),
  UNIQUE KEY `email_UNIQUE` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `User Skills`
--

DROP TABLE IF EXISTS `User Skills`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `User Skills` (
  `user_id` int NOT NULL,
  `skill_id` int NOT NULL,
  `proficiency_level` varchar(45) DEFAULT NULL,
  `years_experience` decimal(4,1) DEFAULT NULL,
  PRIMARY KEY (`user_id`,`skill_id`),
  KEY `fk_user_skills_skill_idx` (`skill_id`),
  CONSTRAINT `fk_user_skills_skill` FOREIGN KEY (`skill_id`) REFERENCES `Skills` (`skill_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_skills_user` FOREIGN KEY (`user_id`) REFERENCES `User` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
/*!40101 SET character_set_client = @saved_cs_client */;

/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;
/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;
