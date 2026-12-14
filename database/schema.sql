-- Run this in your assigned database.
CREATE TABLE sw_users (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(24) NOT NULL UNIQUE,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB;
CREATE TABLE sw_auth (
 user_id INT UNSIGNED PRIMARY KEY,
 password_hash VARCHAR(255) NOT NULL,
 failures INT NOT NULL DEFAULT 0,
 locked_until DATETIME NULL,
 FOREIGN KEY(user_id) REFERENCES sw_users(id)
) ENGINE=InnoDB;
CREATE TABLE sw_profiles (
 user_id INT UNSIGNED PRIMARY KEY,
 display_name VARCHAR(40) NOT NULL,
 difficulty ENUM('easy','normal','hard') NOT NULL DEFAULT 'normal',
 magic INT UNSIGNED NOT NULL DEFAULT 3,
 story INT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY(user_id) REFERENCES sw_users(id)
) ENGINE=InnoDB;
CREATE TABLE sw_preferences (
 user_id INT UNSIGNED PRIMARY KEY,
 theme ENUM('auto','day','night') NOT NULL DEFAULT 'auto',
 music BOOLEAN NOT NULL DEFAULT 0,
 last_theme ENUM('day','night') NOT NULL DEFAULT 'day',
 theme_hour TINYINT UNSIGNED NOT NULL DEFAULT 12,
 FOREIGN KEY(user_id) REFERENCES sw_users(id)
) ENGINE=InnoDB;
CREATE TABLE sw_puzzles (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 size TINYINT UNSIGNED NOT NULL,
 mode ENUM('workshop','village','gifts') NOT NULL,
 difficulty ENUM('easy','normal','hard') NOT NULL,
 configuration JSON NOT NULL,
 solution_path JSON NOT NULL,
 shuffle_depth SMALLINT UNSIGNED NOT NULL,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 INDEX puzzle_mode(mode,size,difficulty)
) ENGINE=InnoDB;
CREATE TABLE sw_sessions (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL,
 puzzle_id INT UNSIGNED NOT NULL,
 status ENUM('active','abandoned','completed') NOT NULL DEFAULT 'active',
 started_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 ended_at DATETIME(6) NULL,
 moves JSON NOT NULL,
 move_count INT UNSIGNED NOT NULL DEFAULT 0,
 elapsed_ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
 assists TINYINT UNSIGNED NOT NULL DEFAULT 0,
 adaptive BOOLEAN NOT NULL,
 FOREIGN KEY(user_id) REFERENCES sw_users(id),
 FOREIGN KEY(puzzle_id) REFERENCES sw_puzzles(id),
 INDEX player_runs(user_id,status,id),
 INDEX rankings(status,puzzle_id,assists,move_count,elapsed_ms,id)
) ENGINE=InnoDB;
CREATE TABLE sw_inventory (
 user_id INT UNSIGNED NOT NULL,
 gift VARCHAR(32) NOT NULL,
 session_id INT UNSIGNED NOT NULL,
 earned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(user_id,gift),
 FOREIGN KEY(user_id) REFERENCES sw_users(id),
 FOREIGN KEY(session_id) REFERENCES sw_sessions(id)
) ENGINE=InnoDB;
CREATE TABLE sw_analytics (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL,
 session_id INT UNSIGNED NULL,
 event VARCHAR(24) NOT NULL,
 request_key VARCHAR(64) NULL,
 duration_ms DECIMAL(12,3) NOT NULL,
 details JSON NOT NULL,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 FOREIGN KEY(user_id) REFERENCES sw_users(id),
 FOREIGN KEY(session_id) REFERENCES sw_sessions(id),
 UNIQUE KEY repeated_spend(session_id,request_key),
 INDEX player_behavior(user_id,event,created_at),
 INDEX popularity(event,session_id)
) ENGINE=InnoDB;
