-- ============================================================================
-- GITMA – Database Schema, Migration & Seed Data
-- Webová platforma pro správu projektů a balíčků
-- ============================================================================

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;


-- ============================================================================
-- Schema
-- ============================================================================

CREATE TABLE `projekty` (
  `id` int NOT NULL,
  `nazev` varchar(255) NOT NULL,
  `cesta` varchar(255) NOT NULL,
  `cestaNaDisku` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `repozitare` (
  `id` int NOT NULL,
  `nazev` varchar(255) NOT NULL,
  `cesta` varchar(255) NOT NULL,
  `hash` varchar(255) DEFAULT NULL,
  `datum` datetime DEFAULT CURRENT_TIMESTAMP,
  `zarizeni` int DEFAULT NULL,
  `projekt` int DEFAULT NULL,
  `packageListId` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `repozitar_list` (
  `id` int NOT NULL,
  `nazev` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  `cesta` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `uzivatele` (
  `id` int NOT NULL,
  `email` varchar(255) NOT NULL,
  `managed_repositories` varchar(255) DEFAULT NULL,
  `role` enum('admin','vývojář') NOT NULL DEFAULT 'vývojář'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vetve_verze` (
  `id` int NOT NULL,
  `verze` varchar(50) NOT NULL,
  `vetev` varchar(50) NOT NULL,
  `projekt` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `zarizeni` (
  `id` int NOT NULL,
  `nazev` varchar(255) NOT NULL,
  `nazev_xml_soubor` varchar(255) DEFAULT NULL,
  `nazev_files_soubor` varchar(255) DEFAULT NULL,
  `vetev_verze` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `action_logs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `log_date` DATE NOT NULL UNIQUE,
  `log_content` LONGTEXT NOT NULL COMMENT 'JSON array of log entries for the day',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` ENUM('active', 'completed') DEFAULT 'active',
  PRIMARY KEY (`id`),
  INDEX `idx_log_date` (`log_date`),
  INDEX `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- ============================================================================
-- Keys & Indexes
-- ============================================================================

ALTER TABLE `projekty`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_projekt` (`nazev`,`cesta`);

ALTER TABLE `repozitare`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cesta` (`cesta`),
  ADD KEY `idx_zarizeni_id` (`zarizeni`),
  ADD KEY `fk_repozitar2_projekt` (`projekt`),
  ADD KEY `idx_packageListId` (`packageListId`);

ALTER TABLE `repozitar_list`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_package` (`nazev`,`cesta`),
  ADD KEY `idx_package_list_nazev` (`nazev`),
  ADD KEY `idx_package_list_cesta` (`cesta`);

ALTER TABLE `vetve_verze`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_vetve_verze` (`verze`,`vetev`,`projekt`),
  ADD KEY `idx_projekt_id` (`projekt`);

ALTER TABLE `zarizeni`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_zarizeni` (`nazev`,`vetev_verze`),
  ADD KEY `idx_vetev_verze_id` (`vetev_verze`);


ALTER TABLE `projekty`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `repozitare`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `repozitar_list`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `vetve_verze`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `zarizeni`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;


-- ============================================================================
-- Foreign Keys
-- ============================================================================

ALTER TABLE `repozitare`
  ADD CONSTRAINT `fk_repozitar2_package` FOREIGN KEY (`packageListId`) REFERENCES `repozitar_list` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_repozitar2_projekt` FOREIGN KEY (`projekt`) REFERENCES `projekty` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `repozitare_ibfk_1` FOREIGN KEY (`zarizeni`) REFERENCES `zarizeni` (`id`) ON DELETE SET NULL;

ALTER TABLE `vetve_verze`
  ADD CONSTRAINT `vetve_verze_ibfk_1` FOREIGN KEY (`projekt`) REFERENCES `projekty` (`id`) ON DELETE CASCADE;

ALTER TABLE `zarizeni`
  ADD CONSTRAINT `zarizeni_ibfk_1` FOREIGN KEY (`vetev_verze`) REFERENCES `vetve_verze` (`id`) ON DELETE CASCADE;

COMMIT;


-- ============================================================================
-- Seed Data: SmartGrid demo project
-- ============================================================================

INSERT INTO projekty (nazev, cesta, cestaNaDisku) VALUES ('smartgrid', 'smartgrid', NULL);
SET @sg_id = LAST_INSERT_ID();

INSERT INTO vetve_verze (verze, vetev, projekt) VALUES ('1.0', 'release', @sg_id);
SET @v10_id = LAST_INSERT_ID();

INSERT INTO vetve_verze (verze, vetev, projekt) VALUES ('2.0', 'release', @sg_id);
SET @v20_id = LAST_INSERT_ID();

INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('CTRL', 'SG@CTRL.xml', 'SG@CTRL-files', @v10_id);
INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('SNSR', 'SG@SNSR.xml', 'SG@SNSR-files', @v10_id);
INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('GTWY', 'SG@GTWY.xml', 'SG@GTWY-files', @v10_id);

INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('CTRL', 'SG@CTRL.xml', 'SG@CTRL-files', @v20_id);
INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('SNSR', 'SG@SNSR.xml', 'SG@SNSR-files', @v20_id);
INSERT INTO zarizeni (nazev, nazev_xml_soubor, nazev_files_soubor, vetev_verze) VALUES ('GTWY', 'SG@GTWY.xml', 'SG@GTWY-files', @v20_id);

INSERT INTO uzivatele (id, email, role) VALUES (1, 'admin@example.com', 'admin');
INSERT INTO uzivatele (id, email, managed_repositories, role) VALUES (2, 'dev@example.com', '1,2,3', 'vývojář');

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
