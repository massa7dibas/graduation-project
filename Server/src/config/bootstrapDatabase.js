const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");
const pool = require("./db");

async function tableExists(tableName, dbName) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS count
     FROM information_schema.tables
     WHERE table_schema = ? AND table_name = ?`,
    [dbName, tableName]
  );

  return rows[0].count > 0;
}

async function columnExists(tableName, columnName, dbName) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS count
     FROM information_schema.columns
     WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [dbName, tableName, columnName]
  );

  return rows[0].count > 0;
}

async function indexExists(tableName, indexName, dbName) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS count
     FROM information_schema.statistics
     WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [dbName, tableName, indexName]
  );
  return rows[0].count > 0;
}

async function foreignKeyExists(tableName, constraintName, dbName) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS count
     FROM information_schema.referential_constraints
     WHERE constraint_schema = ? AND table_name = ? AND constraint_name = ?`,
    [dbName, tableName, constraintName]
  );

  return rows[0].count > 0;
}

async function ensureUserColumns(dbName) {
  await pool.query(
    "ALTER TABLE users MODIFY COLUMN role ENUM('admin','hr','trainer','trainee','university') NOT NULL"
  );

  const hasCompanyId = await columnExists("users", "company_id", dbName);
  if (!hasCompanyId) {
    await pool.query("ALTER TABLE users ADD COLUMN company_id INT NULL AFTER role");
  }

  const hasUniversityId = await columnExists("users", "university_id", dbName);
  if (!hasUniversityId) {
    await pool.query("ALTER TABLE users ADD COLUMN university_id INT NULL AFTER company_id");
  }

  const hasPassword = await columnExists("users", "password_hash", dbName);
  if (!hasPassword) {
    await pool.query("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL AFTER status");
  }

  const hasPhone = await columnExists("users", "phone_number", dbName);
  if (!hasPhone) {
    await pool.query("ALTER TABLE users ADD COLUMN phone_number VARCHAR(30) NULL AFTER email");
  }

  const hasExamPermission = await columnExists("users", "can_manage_company_exam", dbName);
  if (!hasExamPermission) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN can_manage_company_exam TINYINT(1) NOT NULL DEFAULT 0 AFTER company_id"
    );
  }

  const hasInterviewPermission = await columnExists("users", "can_conduct_interview", dbName);
  if (!hasInterviewPermission) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN can_conduct_interview TINYINT(1) NOT NULL DEFAULT 0 AFTER can_manage_company_exam"
    );
  }

  const hasReviewPermission = await columnExists("users", "can_review_company_exam", dbName);
  if (!hasReviewPermission) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN can_review_company_exam TINYINT(1) NOT NULL DEFAULT 0 AFTER can_conduct_interview"
    );
  }

  const hasResetToken = await columnExists("users", "reset_token", dbName);
  if (!hasResetToken) {
    await pool.query("ALTER TABLE users ADD COLUMN reset_token VARCHAR(120) NULL AFTER password_hash");
  }

  const hasResetExpiry = await columnExists("users", "reset_token_expires_at", dbName);
  if (!hasResetExpiry) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN reset_token_expires_at DATETIME NULL AFTER reset_token"
    );
  }

  const hasDesktopLastSeen = await columnExists("users", "desktop_last_seen_at", dbName);
  if (!hasDesktopLastSeen) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN desktop_last_seen_at DATETIME NULL AFTER reset_token_expires_at"
    );
  }

  const hasDesktopPresenceActive = await columnExists("users", "desktop_presence_active", dbName);
  if (!hasDesktopPresenceActive) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN desktop_presence_active TINYINT(1) NOT NULL DEFAULT 0 AFTER desktop_last_seen_at"
    );
  }
}

async function ensureCompanyColumns(dbName) {
  const hasCreator = await columnExists("companies", "created_by_hr_user_id", dbName);
  if (!hasCreator) {
    await pool.query("ALTER TABLE companies ADD COLUMN created_by_hr_user_id INT NULL AFTER industry");
  }

  const hasPhone = await columnExists("companies", "contact_phone", dbName);
  if (!hasPhone) {
    await pool.query("ALTER TABLE companies ADD COLUMN contact_phone VARCHAR(40) NULL AFTER email");
  }

  const hasActive = await columnExists("companies", "is_active", dbName);
  if (!hasActive) {
    await pool.query("ALTER TABLE companies ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER created_by_hr_user_id");
  }

  const hasRequiredTrainingHours = await columnExists("companies", "required_training_hours", dbName);
  if (!hasRequiredTrainingHours) {
    await pool.query(
      "ALTER TABLE companies ADD COLUMN required_training_hours DECIMAL(8,2) NOT NULL DEFAULT 320 AFTER is_active"
    );
  }
}

async function ensureUserRelationshipConstraints(dbName) {
  const hasCompanyFk = await foreignKeyExists("users", "fk_users_company", dbName);
  if (!hasCompanyFk) {
    await pool.query(
      "ALTER TABLE users ADD CONSTRAINT fk_users_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL"
    );
  }

  const hasUniversityFk = await foreignKeyExists("users", "fk_users_university", dbName);
  if (!hasUniversityFk) {
    await pool.query(
      "ALTER TABLE users ADD CONSTRAINT fk_users_university FOREIGN KEY (university_id) REFERENCES university_profiles(id) ON DELETE SET NULL"
    );
  }
}

async function ensureUniversityAndSubscriptionTables(dbName) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS university_profiles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL UNIQUE,
      contact_email VARCHAR(180) NOT NULL UNIQUE,
      contact_phone VARCHAR(40) NULL,
      student_email_domain VARCHAR(180) NOT NULL UNIQUE,
      admin_user_id INT NOT NULL UNIQUE,
      status ENUM('active','inactive') NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_subscriptions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      company_id INT NOT NULL,
      plan_type ENUM('annual') NOT NULL DEFAULT 'annual',
      starts_at DATE NOT NULL,
      ends_at DATE NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      notes VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS university_subscriptions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      university_id INT NOT NULL,
      plan_type ENUM('monthly') NOT NULL DEFAULT 'monthly',
      starts_at DATE NOT NULL,
      ends_at DATE NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      notes VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (university_id) REFERENCES university_profiles(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS university_company_contracts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      university_id INT NOT NULL,
      company_id INT NOT NULL,
      requested_by_university_user_id INT NOT NULL,
      reviewed_by_hr_user_id INT NULL,
      status ENUM('pending','active','declined','change_requested','cancelled') NOT NULL DEFAULT 'pending',
      training_plan TEXT NULL,
      plan_change_comment TEXT NULL,
      plan_change_requested_by_user_id INT NULL,
      plan_change_requested_at DATETIME NULL,
      cancellation_reason TEXT NULL,
      cancelled_by_user_id INT NULL,
      cancelled_at DATETIME NULL,
      requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME NULL,
      activated_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (university_id) REFERENCES university_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (requested_by_university_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by_hr_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (plan_change_requested_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS university_contract_attachments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      contract_id INT NOT NULL,
      uploaded_by_hr_user_id INT NULL,
      file_path VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (contract_id) REFERENCES university_company_contracts(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by_hr_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS university_weekly_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      university_id INT NOT NULL,
      trainee_id INT NOT NULL,
      week_number INT NOT NULL,
      summary TEXT NULL,
      university_note TEXT NULL,
      viewed_by_university TINYINT(1) NOT NULL DEFAULT 0,
      viewed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (university_id) REFERENCES university_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_university_trainee_week (university_id, trainee_id, week_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function ensureUniversityContractWorkflowColumns(dbName) {
  await pool.query(
    "ALTER TABLE university_company_contracts MODIFY COLUMN status ENUM('pending','active','declined','change_requested','cancelled') NOT NULL DEFAULT 'pending'"
  );

  const columns = [
    ["plan_change_comment", "TEXT NULL AFTER training_plan"],
    ["plan_change_requested_by_user_id", "INT NULL AFTER plan_change_comment"],
    ["plan_change_requested_at", "DATETIME NULL AFTER plan_change_requested_by_user_id"],
    ["cancellation_reason", "TEXT NULL AFTER plan_change_requested_at"],
    ["cancelled_by_user_id", "INT NULL AFTER cancellation_reason"],
    ["cancelled_at", "DATETIME NULL AFTER cancelled_by_user_id"],
  ];

  for (const [columnName, definition] of columns) {
    const exists = await columnExists("university_company_contracts", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE university_company_contracts ADD COLUMN ${columnName} ${definition}`);
    }
  }

  const foreignKeys = [
    [
      "fk_ucc_plan_change_requested_by",
      "ALTER TABLE university_company_contracts ADD CONSTRAINT fk_ucc_plan_change_requested_by FOREIGN KEY (plan_change_requested_by_user_id) REFERENCES users(id) ON DELETE SET NULL",
    ],
    [
      "fk_ucc_cancelled_by",
      "ALTER TABLE university_company_contracts ADD CONSTRAINT fk_ucc_cancelled_by FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE SET NULL",
    ],
  ];

  for (const [constraintName, sql] of foreignKeys) {
    const exists = await foreignKeyExists("university_company_contracts", constraintName, dbName);
    if (!exists) {
      await pool.query(sql);
    }
  }
}

async function ensureConversationTables(dbName) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      conversation_type ENUM('direct','contract') NOT NULL DEFAULT 'direct',
      contract_id INT NULL,
      created_by_user_id INT NULL,
      last_message_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (contract_id) REFERENCES university_company_contracts(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_participants (
      conversation_id INT NOT NULL,
      user_id INT NOT NULL,
      joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      last_seen_at DATETIME NULL,
      PRIMARY KEY (conversation_id, user_id),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_messages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      conversation_id INT NOT NULL,
      sender_user_id INT NOT NULL,
      text_content TEXT NULL,
      deleted_at DATETIME NULL,
      deleted_by_user_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (deleted_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_message_attachments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      message_id INT NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      attachment_kind ENUM('image','video','audio','document','other') NOT NULL DEFAULT 'other',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(
    "ALTER TABLE conversation_message_attachments MODIFY COLUMN attachment_kind ENUM('image','video','audio','document','other') NOT NULL DEFAULT 'other'"
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_message_receipts (
      message_id INT NOT NULL,
      recipient_user_id INT NOT NULL,
      sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      delivered_at DATETIME NULL,
      read_at DATETIME NULL,
      PRIMARY KEY (message_id, recipient_user_id),
      FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_message_reactions (
      message_id INT NOT NULL,
      user_id INT NOT NULL,
      reaction VARCHAR(32) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (message_id, user_id),
      FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const lastMessageFkExists = await foreignKeyExists("conversations", "fk_conversations_last_message", dbName);
  if (!lastMessageFkExists) {
    await pool.query(
      "ALTER TABLE conversations ADD CONSTRAINT fk_conversations_last_message FOREIGN KEY (last_message_id) REFERENCES conversation_messages(id) ON DELETE SET NULL"
    );
  }
}

async function ensureExamConstraints(dbName) {
  const hasUniqueCompanyExam = await indexExists("exams", "uniq_company_exam", dbName);
  if (!hasUniqueCompanyExam) {
    await pool.query("ALTER TABLE exams ADD UNIQUE KEY uniq_company_exam (company_id)");
  }
}

async function ensureExamMetadataColumns(dbName) {
  const hasPassScore = await columnExists("exams", "pass_score", dbName);
  if (!hasPassScore) {
    await pool.query("ALTER TABLE exams ADD COLUMN pass_score INT NOT NULL DEFAULT 60 AFTER duration_minutes");
  }

  const hasOverview = await columnExists("exams", "overview_text", dbName);
  if (!hasOverview) {
    await pool.query("ALTER TABLE exams ADD COLUMN overview_text TEXT NULL AFTER pass_score");
  }

  const hasTopics = await columnExists("exams", "topics_json", dbName);
  if (!hasTopics) {
    await pool.query("ALTER TABLE exams ADD COLUMN topics_json JSON NULL AFTER overview_text");
  }

  const hasNavigationFlag = await columnExists("exams", "allow_back_navigation", dbName);
  if (!hasNavigationFlag) {
    await pool.query(
      "ALTER TABLE exams ADD COLUMN allow_back_navigation TINYINT(1) NOT NULL DEFAULT 1 AFTER topics_json"
    );
  }
}

async function ensureInterviewCodeColumns(dbName) {
  const columns = [
    ["stdin_text", "TEXT NULL AFTER content"],
    ["last_run_stdout", "LONGTEXT NULL AFTER stdin_text"],
    ["last_run_stderr", "LONGTEXT NULL AFTER last_run_stdout"],
    ["last_run_compile_output", "LONGTEXT NULL AFTER last_run_stderr"],
    ["last_run_status", "VARCHAR(120) NULL AFTER last_run_compile_output"],
    ["last_run_at", "DATETIME NULL AFTER last_run_status"],
  ];

  for (const [columnName, definition] of columns) {
    const exists = await columnExists("interview_live_code", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE interview_live_code ADD COLUMN ${columnName} ${definition}`);
    }
  }
}

async function ensureRecommendationColumns(dbName) {
  const hasInterviewInvitationId = await columnExists("trainee_recommendations", "interview_invitation_id", dbName);
  if (!hasInterviewInvitationId) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD COLUMN interview_invitation_id INT NULL AFTER exam_submission_id"
    );
  }

  const hasExamInvitationId = await columnExists("trainee_recommendations", "exam_invitation_id", dbName);
  if (!hasExamInvitationId) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD COLUMN exam_invitation_id INT NULL AFTER exam_id"
    );
  }

  const hasRecommendationType = await columnExists("trainee_recommendations", "recommendation_type", dbName);
  if (!hasRecommendationType) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD COLUMN recommendation_type ENUM('exam','interview','progress') NOT NULL DEFAULT 'exam' AFTER source"
    );
  }

  const hasProvider = await columnExists("trainee_recommendations", "provider", dbName);
  if (!hasProvider) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD COLUMN provider ENUM('openai','heuristic','trainer') NULL AFTER recommendation_type"
    );
  }

  const hasExamId = await columnExists("trainee_recommendations", "exam_id", dbName);
  if (!hasExamId) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD COLUMN exam_id INT NULL AFTER recommendation"
    );
  }

  const hasExamFk = await foreignKeyExists("trainee_recommendations", "fk_recommendation_exam", dbName);
  if (!hasExamFk) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD CONSTRAINT fk_recommendation_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE SET NULL"
    );
  }

  const hasExamInvitationFk = await foreignKeyExists(
    "trainee_recommendations",
    "fk_recommendation_exam_invitation",
    dbName
  );
  if (!hasExamInvitationFk) {
    await pool.query(
      "ALTER TABLE trainee_recommendations ADD CONSTRAINT fk_recommendation_exam_invitation FOREIGN KEY (exam_invitation_id) REFERENCES exam_invitations(id) ON DELETE CASCADE"
    );
  }

  const hasInterviewFk = await foreignKeyExists(
    "trainee_recommendations",
    "fk_recommendation_interview_invitation",
    dbName
  );
  if (hasInterviewFk) {
    await pool.query("ALTER TABLE trainee_recommendations DROP FOREIGN KEY fk_recommendation_interview_invitation");
  }
  await pool.query(
    "ALTER TABLE trainee_recommendations ADD CONSTRAINT fk_recommendation_interview_invitation FOREIGN KEY (interview_invitation_id) REFERENCES interview_invitations(id) ON DELETE CASCADE"
  );
}

async function ensureInterviewInvitationColumns(dbName) {
  const columns = [
    ["status", "VARCHAR(30) NOT NULL DEFAULT 'pending' AFTER notes"],
    ["completed_at", "DATETIME NULL AFTER status"],
    ["recording_path", "VARCHAR(255) NULL AFTER notes"],
    ["recording_status", "VARCHAR(40) NULL AFTER recording_path"],
    ["recording_transcript", "LONGTEXT NULL AFTER recording_status"],
    ["recording_summary", "LONGTEXT NULL AFTER recording_transcript"],
    ["recording_started_at", "DATETIME NULL AFTER recording_summary"],
    ["recording_stopped_at", "DATETIME NULL AFTER recording_started_at"],
  ];

  for (const [columnName, definition] of columns) {
    const exists = await columnExists("interview_invitations", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE interview_invitations ADD COLUMN ${columnName} ${definition}`);
    }
  }
}

async function ensureTrainingWorkspaceTables(dbName) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_tasks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      title VARCHAR(180) NOT NULL,
      description TEXT NULL,
      task_kind VARCHAR(40) NOT NULL DEFAULT 'general',
      priority VARCHAR(20) NOT NULL DEFAULT 'medium',
      estimated_minutes INT NOT NULL DEFAULT 0,
      resource_link VARCHAR(255) NULL,
      due_at DATETIME NOT NULL,
      status ENUM('todo','in_progress','submitted','needs_revision','done','cancelled') NOT NULL DEFAULT 'todo',
      completed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_weekly_schedule (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      weekday ENUM('sunday','monday','tuesday','wednesday','thursday','friday','saturday') NOT NULL,
      start_time TIME NOT NULL,
      end_time TIME NOT NULL,
      break_start TIME NULL,
      break_end TIME NULL,
      notes VARCHAR(255) NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_trainee_weekday_schedule (trainee_id, weekday)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_attendance (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      marked_by_trainer_id INT NOT NULL,
      attendance_date DATE NOT NULL,
      attended TINYINT(1) NOT NULL DEFAULT 0,
      worked_minutes INT NOT NULL DEFAULT 0,
      notes VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (marked_by_trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_trainee_attendance_day (trainee_id, attendance_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_task_comments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      task_id INT NOT NULL,
      author_user_id INT NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_task_attachments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      task_id INT NOT NULL,
      uploaded_by_user_id INT NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      attachment_kind ENUM('image','video','document','archive','data','other') NOT NULL DEFAULT 'other',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_task_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      task_id INT NOT NULL,
      submitted_by_user_id INT NOT NULL,
      submission_note TEXT NULL,
      submission_link VARCHAR(255) NULL,
      status ENUM('submitted','needs_revision','approved') NOT NULL DEFAULT 'submitted',
      trainer_feedback TEXT NULL,
      reviewed_by_user_id INT NULL,
      reviewed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (submitted_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_task_submission_attachments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      submission_id INT NOT NULL,
      uploaded_by_user_id INT NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      attachment_kind ENUM('image','video','document','archive','data','other') NOT NULL DEFAULT 'other',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (submission_id) REFERENCES training_task_submissions(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_resources (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      title VARCHAR(180) NOT NULL,
      description TEXT NULL,
      resource_type ENUM('article','video','document','repository','image','checklist','template','other') NOT NULL DEFAULT 'other',
      resource_link VARCHAR(255) NULL,
      file_path VARCHAR(255) NULL,
      original_name VARCHAR(255) NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_meeting_recordings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT NOT NULL,
      uploaded_by_user_id INT NOT NULL,
      recording_key VARCHAR(80) NOT NULL,
      file_role ENUM('video','audio','other') NOT NULL DEFAULT 'other',
      file_path VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NULL,
      file_size INT NOT NULL DEFAULT 0,
      transcript_text LONGTEXT NULL,
      transcript_status VARCHAR(30) NOT NULL DEFAULT 'pending',
      transcript_error TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (meeting_id) REFERENCES interview_invitations(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_training_meeting_recordings_meeting (meeting_id, created_at),
      INDEX idx_training_meeting_recordings_key (recording_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const trainingMeetingRecordingColumns = [
    ["transcript_text", "LONGTEXT NULL AFTER file_size"],
    ["transcript_file_path", "VARCHAR(255) NULL AFTER transcript_text"],
    ["transcript_status", "VARCHAR(30) NOT NULL DEFAULT 'pending' AFTER transcript_file_path"],
    ["transcript_error", "TEXT NULL AFTER transcript_status"],
  ];

  for (const [columnName, definition] of trainingMeetingRecordingColumns) {
    const exists = await columnExists("training_meeting_recordings", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE training_meeting_recordings ADD COLUMN ${columnName} ${definition}`);
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_announcements (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      created_by_user_id INT NOT NULL,
      title VARCHAR(180) NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_shared_projects (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL UNIQUE,
      trainer_id INT NOT NULL,
      name VARCHAR(180) NOT NULL,
      description TEXT NULL,
      updated_by_user_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_shared_project_files (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_id INT NOT NULL,
      relative_path VARCHAR(500) NOT NULL,
      content LONGTEXT NOT NULL,
      encoding VARCHAR(20) NOT NULL DEFAULT 'utf8',
      language VARCHAR(50) NULL,
      file_size INT NOT NULL DEFAULT 0,
      updated_by_user_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES training_shared_projects(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_shared_project_file_path (project_id, relative_path)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_code_projects (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      owner_user_id INT NOT NULL,
      company_id INT NULL,
      name VARCHAR(180) NOT NULL,
      description TEXT NULL,
      storage_key VARCHAR(120) NULL UNIQUE,
      share_with_company_trainers TINYINT(1) NOT NULL DEFAULT 0,
      updated_by_user_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_training_code_projects_trainer (trainer_id),
      INDEX idx_training_code_projects_trainee (trainee_id),
      INDEX idx_training_code_projects_company_share (company_id, share_with_company_trainers)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_code_project_files (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_id INT NOT NULL,
      relative_path VARCHAR(500) NOT NULL,
      encoding VARCHAR(20) NOT NULL DEFAULT 'utf8',
      language VARCHAR(50) NULL,
      file_size INT NOT NULL DEFAULT 0,
      updated_by_user_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES training_code_projects(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_training_code_project_file_path (project_id, relative_path)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_code_review_comments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NULL,
      task_id INT NULL,
      author_user_id INT NOT NULL,
      file_path VARCHAR(500) NOT NULL,
      line_number INT NOT NULL DEFAULT 1,
      block_end_line INT NULL,
      comment_scope ENUM('line','block','file') NOT NULL DEFAULT 'line',
      comment_type ENUM('note','suggestion','warning') NOT NULL DEFAULT 'note',
      body TEXT NOT NULL,
      status ENUM('open','still_working','resolved') NOT NULL DEFAULT 'open',
      resolved_by_user_id INT NULL,
      resolved_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      INDEX idx_training_review_comments_trainee (trainee_id, status),
      INDEX idx_training_review_comments_task (task_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_code_review_decisions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NULL,
      task_id INT NULL,
      decided_by_user_id INT NOT NULL,
      decision ENUM('pending','approved','request_changes','needs_discussion') NOT NULL DEFAULT 'pending',
      cleanliness_rating INT NOT NULL DEFAULT 3,
      performance_rating INT NOT NULL DEFAULT 3,
      architecture_rating INT NOT NULL DEFAULT 3,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (decided_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_training_review_decisions_trainee (trainee_id, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_workspace_notes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      author_user_id INT NOT NULL,
      task_id INT NULL,
      title VARCHAR(180) NOT NULL,
      body TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE SET NULL,
      INDEX idx_training_notes_trainee (trainee_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_session_events (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      actor_user_id INT NOT NULL,
      event_type VARCHAR(60) NOT NULL DEFAULT 'workspace',
      title VARCHAR(180) NOT NULL,
      detail TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_training_session_events_trainee (trainee_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_assistant_interactions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      user_id INT NOT NULL,
      task_id INT NULL,
      prompt_text TEXT NOT NULL,
      normalized_prompt VARCHAR(1000) NOT NULL,
      answer_text LONGTEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES training_tasks(id) ON DELETE SET NULL,
      INDEX idx_training_assistant_interactions_created (created_at),
      INDEX idx_training_assistant_interactions_trainee (trainee_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function ensureTrainingWorkspaceColumns(dbName) {
  const taskColumns = [
    ["task_kind", "VARCHAR(40) NOT NULL DEFAULT 'general' AFTER description"],
    ["priority", "VARCHAR(20) NOT NULL DEFAULT 'medium' AFTER task_kind"],
    ["estimated_minutes", "INT NOT NULL DEFAULT 0 AFTER priority"],
    ["resource_link", "VARCHAR(255) NULL AFTER estimated_minutes"],
    ["started_at", "DATETIME NULL AFTER due_at"],
  ];

  for (const [columnName, definition] of taskColumns) {
    const exists = await columnExists("training_tasks", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE training_tasks ADD COLUMN ${columnName} ${definition}`);
    }
  }

  await pool.query(
    "ALTER TABLE training_tasks MODIFY COLUMN status ENUM('pending','completed','cancelled','todo','in_progress','submitted','needs_revision','done') NOT NULL DEFAULT 'todo'"
  );

  const legacyStatusMap = [
    ["pending", "todo"],
    ["completed", "done"],
  ];

  for (const [fromStatus, toStatus] of legacyStatusMap) {
    await pool.query("UPDATE training_tasks SET status = ? WHERE status = ?", [toStatus, fromStatus]);
  }

  await pool.query(
    "ALTER TABLE training_tasks MODIFY COLUMN status ENUM('todo','in_progress','submitted','needs_revision','done','cancelled') NOT NULL DEFAULT 'todo'"
  );

  await pool.query(
    "UPDATE training_tasks SET started_at = COALESCE(started_at, updated_at) WHERE status = 'in_progress'"
  );

  const reviewCommentColumns = [
    ["block_end_line", "INT NULL AFTER line_number"],
    ["comment_scope", "ENUM('line','block','file') NOT NULL DEFAULT 'line' AFTER block_end_line"],
    ["comment_type", "ENUM('note','suggestion','warning') NOT NULL DEFAULT 'note' AFTER comment_scope"],
  ];

  for (const [columnName, definition] of reviewCommentColumns) {
    const exists = await columnExists("training_code_review_comments", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE training_code_review_comments ADD COLUMN ${columnName} ${definition}`);
    }
  }

  await pool.query(
    "ALTER TABLE training_code_review_comments MODIFY COLUMN status ENUM('open','still_working','resolved') NOT NULL DEFAULT 'open'"
  );

  const reviewDecisionColumns = [
    ["cleanliness_rating", "INT NOT NULL DEFAULT 3 AFTER decision"],
    ["performance_rating", "INT NOT NULL DEFAULT 3 AFTER cleanliness_rating"],
    ["architecture_rating", "INT NOT NULL DEFAULT 3 AFTER performance_rating"],
  ];

  for (const [columnName, definition] of reviewDecisionColumns) {
    const exists = await columnExists("training_code_review_decisions", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE training_code_review_decisions ADD COLUMN ${columnName} ${definition}`);
    }
  }

  await pool.query(
    "ALTER TABLE training_code_review_decisions MODIFY COLUMN decision ENUM('pending','approved','request_changes','needs_discussion') NOT NULL DEFAULT 'pending'"
  );
}

async function ensureExamInvitationSecurityColumns(dbName) {
  const columns = [
    ["exam_started_at", "DATETIME NULL AFTER last_opened_at"],
    ["exam_session_token", "VARCHAR(120) NULL AFTER exam_started_at"],
  ];

  for (const [columnName, definition] of columns) {
    const exists = await columnExists("exam_invitations", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE exam_invitations ADD COLUMN ${columnName} ${definition}`);
    }
  }
}

async function ensureExamQuestionPointsColumn(dbName) {
  const hasPoints = await columnExists("exam_questions", "points", dbName);
  if (!hasPoints) {
    await pool.query("ALTER TABLE exam_questions ADD COLUMN points INT NOT NULL DEFAULT 1 AFTER question_text");
  }
}

async function ensureExamAttemptSummaryColumn(dbName) {
  const hasSummary = await columnExists("exam_attempts", "recommendation_summary", dbName);
  if (!hasSummary) {
    await pool.query(
      "ALTER TABLE exam_attempts ADD COLUMN recommendation_summary TEXT NULL AFTER recommendation"
    );
  }
}

async function ensureExamAttemptStatusEnum() {
  await pool.query(
    "ALTER TABLE exam_attempts MODIFY COLUMN status ENUM('passed','failed','under_review') NOT NULL"
  );
}

async function ensureExamAttemptReviewColumns(dbName) {
  const columns = [
    ["auto_earned_points", "DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER score"],
    ["auto_total_points", "DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER auto_earned_points"],
    ["manual_total_points", "DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER auto_total_points"],
    ["reviewed_by_trainer_id", "INT NULL AFTER recommendation_summary"],
    ["reviewed_at", "DATETIME NULL AFTER reviewed_by_trainer_id"],
  ];

  for (const [columnName, definition] of columns) {
    const exists = await columnExists("exam_attempts", columnName, dbName);
    if (!exists) {
      await pool.query(`ALTER TABLE exam_attempts ADD COLUMN ${columnName} ${definition}`);
    }
  }

  const hasReviewFk = await foreignKeyExists("exam_attempts", "fk_exam_attempt_reviewer", dbName);
  if (!hasReviewFk) {
    await pool.query(
      "ALTER TABLE exam_attempts ADD CONSTRAINT fk_exam_attempt_reviewer FOREIGN KEY (reviewed_by_trainer_id) REFERENCES users(id) ON DELETE SET NULL"
    );
  }
}

async function ensureUtf8mb4Tables(dbName) {
  const tables = [
    "users",
    "companies",
    "company_subscriptions",
    "exams",
    "exam_submissions",
    "trainer_assignments",
    "company_applications",
    "company_membership_requests",
    "exam_questions",
    "exam_invitations",
    "exam_attempts",
    "exam_attempt_manual_reviews",
    "interview_invitations",
    "interview_live_code",
    "trainee_progress",
    "trainee_recommendations",
    "university_profiles",
    "university_subscriptions",
    "university_company_contracts",
    "university_contract_attachments",
    "university_weekly_reports",
    "conversations",
    "conversation_participants",
    "conversation_messages",
    "conversation_message_attachments",
    "conversation_message_receipts",
    "conversation_message_reactions",
    "training_tasks",
    "trainee_weekly_schedule",
    "trainee_attendance",
  ];

  for (const table of tables) {
    const exists = await tableExists(table, dbName);
    if (exists) {
      await pool.query(`ALTER TABLE \`${table}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    }
  }
}

async function seedUsers() {
  const defaultPassword = await bcrypt.hash("123456", 10);

  await pool.query(
    `INSERT INTO users (full_name, email, role, password_hash) VALUES
      ('Site Administrator', 'admin@internova.ai', 'admin', ?),
      ('HR Admin', 'hr@internova.ai', 'hr', ?),
      ('Mona Trainer', 'trainer.mona@internova.ai', 'trainer', ?),
      ('Omar Trainer', 'trainer.omar@internova.ai', 'trainer', ?),
      ('Alaa Trainee', 'trainee.alaa@internova.ai', 'trainee', ?),
      ('Yazan Trainee', 'trainee.yazan@internova.ai', 'trainee', ?),
      ('An-Najah National University', 'najah.admin@internova.ai', 'university', ?)
    ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
    [
      defaultPassword,
      defaultPassword,
      defaultPassword,
      defaultPassword,
      defaultPassword,
      defaultPassword,
      defaultPassword,
    ]
  );

  await pool.query("UPDATE users SET password_hash = COALESCE(password_hash, ?)", [defaultPassword]);
}

async function bootstrapDatabase() {
  const host = process.env.DB_HOST || "127.0.0.1";
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || "root";
  const password = process.env.DB_PASSWORD || "";
  const dbName = process.env.DB_NAME || "Internova";

  const admin = await mysql.createConnection({ host, port, user, password });
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`ALTER DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();

  await pool.query("SET NAMES utf8mb4");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(180) NOT NULL UNIQUE,
      phone_number VARCHAR(30) NULL,
      role ENUM('admin','hr','trainer','trainee','university') NOT NULL,
      company_id INT NULL,
      university_id INT NULL,
      can_manage_company_exam TINYINT(1) NOT NULL DEFAULT 0,
      can_conduct_interview TINYINT(1) NOT NULL DEFAULT 0,
      can_review_company_exam TINYINT(1) NOT NULL DEFAULT 0,
      status ENUM('active','inactive') DEFAULT 'active',
      password_hash VARCHAR(255) NULL,
      reset_token VARCHAR(120) NULL,
      reset_token_expires_at DATETIME NULL,
      desktop_last_seen_at DATETIME NULL,
      desktop_presence_active TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS companies (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(140) NOT NULL,
      email VARCHAR(180) NOT NULL UNIQUE,
      contact_phone VARCHAR(40) NULL,
      industry VARCHAR(120) NOT NULL,
      created_by_hr_user_id INT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exams (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      exam_type ENUM('mcq','theory','coding','live_video','recorded_video','proctored') NOT NULL,
      scheduled_at DATETIME NOT NULL,
      duration_minutes INT NOT NULL,
      pass_score INT NOT NULL DEFAULT 60,
      overview_text TEXT NULL,
      topics_json JSON NULL,
      allow_back_navigation TINYINT(1) NOT NULL DEFAULT 1,
      company_id INT NULL,
      created_by_trainer_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by_trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      exam_id INT NOT NULL,
      trainee_id INT NOT NULL,
      score DECIMAL(5,2) NOT NULL,
      ai_track ENUM('frontend','backend','qa') NOT NULL,
      ai_decision ENUM('accept','reject') NOT NULL,
      hr_decision ENUM('pending','accept','reject') DEFAULT 'pending',
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainer_assignments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      assigned_by_hr_id INT NOT NULL,
      track ENUM('frontend','backend','qa') NOT NULL,
      assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (assigned_by_hr_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_trainee (trainee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_applications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      company_id INT NOT NULL,
      trainee_id INT NOT NULL,
      full_name VARCHAR(180) NOT NULL,
      gpa_value DECIMAL(5,2) NOT NULL,
      gpa_scale ENUM('4','100') NOT NULL,
      message TEXT NOT NULL,
      cv_path VARCHAR(255) NOT NULL,
      status ENUM('pending','approved','rejected') DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_company_trainee_application (company_id, trainee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_membership_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      company_id INT NOT NULL,
      requested_role ENUM('hr','trainer') NOT NULL,
      status ENUM('pending','approved','rejected') DEFAULT 'pending',
      reviewed_by_hr_user_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by_hr_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_questions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      exam_id INT NOT NULL,
      question_type ENUM(
        'mcq',
        'true_false',
        'short_answer',
        'debugging',
        'fill_blank',
        'coding',
        'code_analysis',
        'logic_scenario'
      ) NOT NULL,
      question_text TEXT NOT NULL,
      points INT NOT NULL DEFAULT 1,
      options_json JSON NULL,
      correct_answer_text TEXT NULL,
      explanation TEXT NULL,
      visible_test_cases_json JSON NULL,
      hidden_test_cases_json JSON NULL,
      created_by_trainer_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by_trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_invitations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      exam_id INT NOT NULL,
      trainee_id INT NOT NULL,
      invited_by_hr_id INT NOT NULL,
      invitation_token VARCHAR(120) NOT NULL UNIQUE,
      overview_text TEXT NULL,
      topics_json JSON NULL,
      email_sent_at DATETIME NULL,
      last_opened_at DATETIME NULL,
      exam_started_at DATETIME NULL,
      exam_session_token VARCHAR(120) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (invited_by_hr_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_exam_trainee_invitation (exam_id, trainee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_attempts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      exam_id INT NOT NULL,
      trainee_id INT NOT NULL,
      invitation_id INT NOT NULL,
      answers_json JSON NULL,
      score DECIMAL(5,2) NOT NULL,
      auto_earned_points DECIMAL(8,2) NOT NULL DEFAULT 0,
      auto_total_points DECIMAL(8,2) NOT NULL DEFAULT 0,
      manual_total_points DECIMAL(8,2) NOT NULL DEFAULT 0,
      status ENUM('passed','failed','under_review') NOT NULL,
      recommendation VARCHAR(120) NULL,
      recommendation_summary TEXT NULL,
      reviewed_by_trainer_id INT NULL,
      reviewed_at DATETIME NULL,
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (invitation_id) REFERENCES exam_invitations(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by_trainer_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE KEY uniq_exam_trainee_attempt (exam_id, trainee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_attempt_manual_reviews (
      id INT AUTO_INCREMENT PRIMARY KEY,
      attempt_id INT NOT NULL,
      question_id INT NOT NULL,
      trainer_id INT NOT NULL,
      awarded_points DECIMAL(8,2) NOT NULL DEFAULT 0,
      feedback TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (attempt_id) REFERENCES exam_attempts(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES exam_questions(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_attempt_question_review (attempt_id, question_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS interview_invitations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      invited_by_hr_id INT NOT NULL,
      interview_token VARCHAR(120) NOT NULL UNIQUE,
      room_name VARCHAR(180) NOT NULL UNIQUE,
      scheduled_at DATETIME NOT NULL,
      duration_minutes INT NOT NULL,
      meeting_link VARCHAR(255) NOT NULL,
      notes TEXT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      completed_at DATETIME NULL,
      recording_path VARCHAR(255) NULL,
      recording_status VARCHAR(40) NULL,
      recording_transcript LONGTEXT NULL,
      recording_summary LONGTEXT NULL,
      recording_started_at DATETIME NULL,
      recording_stopped_at DATETIME NULL,
      email_sent_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (invited_by_hr_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS interview_live_code (
      id INT AUTO_INCREMENT PRIMARY KEY,
      interview_id INT NOT NULL,
      language VARCHAR(40) NOT NULL DEFAULT 'java',
      content LONGTEXT NOT NULL,
      stdin_text TEXT NULL,
      last_run_stdout LONGTEXT NULL,
      last_run_stderr LONGTEXT NULL,
      last_run_compile_output LONGTEXT NULL,
      last_run_status VARCHAR(120) NULL,
      last_run_at DATETIME NULL,
      updated_by_user_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (interview_id) REFERENCES interview_invitations(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE KEY uniq_interview_code (interview_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_progress (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      company_id INT NOT NULL,
      training_hours DECIMAL(8,2) DEFAULT 0,
      trainer_evaluation TEXT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_progress (trainee_id, trainer_id, company_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS training_weekly_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      company_id INT NOT NULL,
      week_year INT NOT NULL,
      week_number INT NOT NULL,
      summary TEXT NOT NULL,
      status ENUM('submitted','viewed','needs_revision') NOT NULL DEFAULT 'submitted',
      trainer_comment TEXT NULL,
      submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_training_weekly_report (trainee_id, week_year, week_number),
      INDEX idx_training_weekly_reports_company (company_id, status),
      INDEX idx_training_weekly_reports_trainer (trainer_id, reviewed_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_final_report_questions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      company_id INT NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      question_text TEXT NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      INDEX idx_company_final_report_questions (company_id, is_active, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_final_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      trainer_id INT NOT NULL,
      company_id INT NOT NULL,
      status ENUM('submitted','viewed') NOT NULL DEFAULT 'submitted',
      submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_trainee_final_report (trainee_id, company_id),
      INDEX idx_trainee_final_reports_company (company_id, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_final_report_answers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      final_report_id INT NOT NULL,
      question_id INT NOT NULL,
      answer_text TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (final_report_id) REFERENCES trainee_final_reports(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES company_final_report_questions(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_final_report_answer (final_report_id, question_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trainee_recommendations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      trainee_id INT NOT NULL,
      company_id INT NOT NULL,
      source ENUM('ai','trainer') NOT NULL,
      recommendation_type ENUM('exam','interview','progress') NOT NULL DEFAULT 'exam',
      provider ENUM('openai','heuristic','trainer') NULL,
      summary TEXT NULL,
      recommendation TEXT NOT NULL,
      exam_id INT NULL,
      exam_invitation_id INT NULL,
      exam_submission_id INT NULL,
      interview_invitation_id INT NULL,
      trainer_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainee_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE SET NULL,
      FOREIGN KEY (exam_invitation_id) REFERENCES exam_invitations(id) ON DELETE CASCADE,
      FOREIGN KEY (exam_submission_id) REFERENCES exam_submissions(id) ON DELETE SET NULL,
      FOREIGN KEY (interview_invitation_id) REFERENCES interview_invitations(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureUniversityAndSubscriptionTables(dbName);
  await ensureUniversityContractWorkflowColumns(dbName);
  await ensureConversationTables(dbName);
  await ensureTrainingWorkspaceTables(dbName);
  await ensureTrainingWorkspaceColumns(dbName);
  await ensureUserColumns(dbName);
  await ensureCompanyColumns(dbName);
  await ensureUserRelationshipConstraints(dbName);
  await ensureExamConstraints(dbName);
  await ensureExamMetadataColumns(dbName);
  await ensureExamInvitationSecurityColumns(dbName);
  await ensureExamQuestionPointsColumn(dbName);
  await ensureExamAttemptSummaryColumn(dbName);
  await ensureExamAttemptStatusEnum();
  await ensureExamAttemptReviewColumns(dbName);
  await ensureInterviewCodeColumns(dbName);
  await ensureInterviewInvitationColumns(dbName);
  await ensureRecommendationColumns(dbName);
  await ensureUtf8mb4Tables(dbName);
  await seedUsers();

  await pool.query(`
    INSERT INTO companies (name, email, contact_phone, industry) VALUES
      ('ITG', 'hr@itg.com', '+970-59-700-1101', 'Technology'),
      ('TechNova', 'contact@technova.com', '+970-59-700-2211', 'Software'),
      ('DataBridge', 'hr@databridge.com', '+970-59-700-4412', 'Analytics')
    ON DUPLICATE KEY UPDATE
      name = VALUES(name),
      contact_phone = VALUES(contact_phone),
      industry = VALUES(industry)
  `);

  await pool.query(`
    UPDATE users u
    INNER JOIN companies c ON c.name = 'ITG'
    SET u.company_id = c.id
    WHERE u.email = 'hr@internova.ai' AND u.company_id IS NULL
  `);

  await pool.query(`
    UPDATE companies c
    INNER JOIN users u ON u.email = 'hr@internova.ai'
    SET c.created_by_hr_user_id = u.id
    WHERE c.name = 'ITG' AND c.created_by_hr_user_id IS NULL
  `);

  await pool.query(`
    INSERT INTO university_profiles (name, contact_email, contact_phone, student_email_domain, admin_user_id)
    SELECT 'An-Najah National University', 'najah.admin@internova.ai', '+970-59-100-7000', 'stu.najah.edu', u.id
    FROM users u
    WHERE u.email = 'najah.admin@internova.ai'
      AND NOT EXISTS (
        SELECT 1
        FROM university_profiles up
        WHERE up.name = 'An-Najah National University'
           OR up.student_email_domain = 'stu.najah.edu'
           OR up.admin_user_id = u.id
      )
  `);

  await pool.query(`
    UPDATE users u
    INNER JOIN university_profiles up ON up.contact_email = u.email
    SET u.university_id = up.id
    WHERE u.role = 'university' AND u.university_id IS NULL
  `);

  await pool.query(`
    INSERT INTO company_subscriptions (company_id, plan_type, starts_at, ends_at, is_active, notes)
    SELECT c.id, 'annual', CURDATE(), DATE_ADD(CURDATE(), INTERVAL 1 YEAR), 1, 'First year free, then annual subscription'
    FROM companies c
    WHERE NOT EXISTS (
      SELECT 1 FROM company_subscriptions cs WHERE cs.company_id = c.id
    )
  `);

  await pool.query(`
    INSERT INTO university_subscriptions (university_id, plan_type, starts_at, ends_at, is_active, notes)
    SELECT up.id, 'monthly', CURDATE(), DATE_ADD(CURDATE(), INTERVAL 1 YEAR), 1, 'First year free, then monthly subscription'
    FROM university_profiles up
    WHERE NOT EXISTS (
      SELECT 1 FROM university_subscriptions us WHERE us.university_id = up.id
    )
  `);

  await pool.query(`
    INSERT INTO university_company_contracts
      (university_id, company_id, requested_by_university_user_id, reviewed_by_hr_user_id, status, training_plan, requested_at, reviewed_at, activated_at)
    SELECT
      up.id,
      c.id,
      uni.id,
      hr.id,
      'active',
      '12-week training plan with onboarding, weekly checkpoints, supervised task delivery, and final evaluation.',
      NOW(),
      NOW(),
      NOW()
    FROM university_profiles up
    INNER JOIN users uni ON uni.id = up.admin_user_id
    INNER JOIN companies c ON c.name = 'TechNova'
    INNER JOIN users hr ON hr.email = 'hr@internova.ai'
    WHERE NOT EXISTS (
      SELECT 1
      FROM university_company_contracts ucc
      WHERE ucc.university_id = up.id AND ucc.company_id = c.id
    )
  `);

  await pool.query(`
    INSERT INTO users (full_name, email, role, password_hash, status)
    SELECT 'Alaa Samer', 's12116027@stu.najah.edu', 'trainee', ?, 'active'
    WHERE NOT EXISTS (
      SELECT 1 FROM users WHERE email = 's12116027@stu.najah.edu'
    )
  `, [await bcrypt.hash("123456", 10)]);

  await pool.query(`
    INSERT INTO users (full_name, email, role, password_hash, status)
    SELECT 'Yousef Nasser', 's12116661@stu.najah.edu', 'trainee', ?, 'active'
    WHERE NOT EXISTS (
      SELECT 1 FROM users WHERE email = 's12116661@stu.najah.edu'
    )
  `, [await bcrypt.hash("123456", 10)]);

  await pool.query(`
    INSERT INTO users (full_name, email, role, password_hash, status)
    SELECT 'Mira Taha', 's12117711@stu.najah.edu', 'trainee', ?, 'active'
    WHERE NOT EXISTS (
      SELECT 1 FROM users WHERE email = 's12117711@stu.najah.edu'
    )
  `, [await bcrypt.hash("123456", 10)]);

  await pool.query(`
    UPDATE users u
    INNER JOIN university_profiles up
      ON LOWER(SUBSTRING_INDEX(u.email, '@', -1)) = LOWER(up.student_email_domain)
    SET u.university_id = up.id
    WHERE u.role = 'trainee' AND (u.university_id IS NULL OR u.university_id <> up.id)
  `);

  await pool.query(`
    UPDATE users u
    INNER JOIN companies c ON c.name = 'TechNova'
    SET u.company_id = c.id
    WHERE u.email IN ('s12116027@stu.najah.edu', 's12116661@stu.najah.edu')
      AND u.company_id IS NULL
  `);

  await pool.query(`
    INSERT INTO university_weekly_reports
      (university_id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at)
    SELECT
      up.id,
      u.id,
      1,
      'Completed 14 training hours and passed the HTML and CSS checkpoint.',
      'Strong start. Follow up on practical frontend tasks next week.',
      1,
      '2026-03-03 09:00:00'
    FROM university_profiles up
    INNER JOIN users u ON u.email = 's12116027@stu.najah.edu'
    WHERE up.contact_email = 'najah.admin@internova.ai'
      AND NOT EXISTS (
        SELECT 1
        FROM university_weekly_reports uwr
        WHERE uwr.university_id = up.id AND uwr.trainee_id = u.id AND uwr.week_number = 1
      )
  `);

  await pool.query(`
    INSERT INTO university_weekly_reports
      (university_id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at)
    SELECT
      up.id,
      u.id,
      2,
      'Started responsive layout tasks and submitted a basic landing page.',
      NULL,
      0,
      NULL
    FROM university_profiles up
    INNER JOIN users u ON u.email = 's12116027@stu.najah.edu'
    WHERE up.contact_email = 'najah.admin@internova.ai'
      AND NOT EXISTS (
        SELECT 1
        FROM university_weekly_reports uwr
        WHERE uwr.university_id = up.id AND uwr.trainee_id = u.id AND uwr.week_number = 2
      )
  `);

  await pool.query(`
    INSERT INTO university_weekly_reports
      (university_id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at)
    SELECT
      up.id,
      u.id,
      1,
      'Completed API integration tasks and submitted the weekly reflection report.',
      'Good progress and clear communication.',
      1,
      '2026-03-04 10:00:00'
    FROM university_profiles up
    INNER JOIN users u ON u.email = 's12116661@stu.najah.edu'
    WHERE up.contact_email = 'najah.admin@internova.ai'
      AND NOT EXISTS (
        SELECT 1
        FROM university_weekly_reports uwr
        WHERE uwr.university_id = up.id AND uwr.trainee_id = u.id AND uwr.week_number = 1
      )
  `);

  await pool.query(`
    INSERT INTO university_weekly_reports
      (university_id, trainee_id, week_number, summary, university_note, viewed_by_university, viewed_at)
    SELECT
      up.id,
      u.id,
      2,
      'Worked on authentication fixes and documented backend endpoints.',
      'Seen by university. Ask for more code samples in the next report.',
      1,
      '2026-03-11 11:00:00'
    FROM university_profiles up
    INNER JOIN users u ON u.email = 's12116661@stu.najah.edu'
    WHERE up.contact_email = 'najah.admin@internova.ai'
      AND NOT EXISTS (
        SELECT 1
        FROM university_weekly_reports uwr
        WHERE uwr.university_id = up.id AND uwr.trainee_id = u.id AND uwr.week_number = 2
      )
  `);
}

module.exports = bootstrapDatabase;
