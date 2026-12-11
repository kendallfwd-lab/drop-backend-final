import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  multipleStatements: true,
});

async function addColumn(table, column, definition) {
  const [rows] = await db.execute(
    'SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',
    [table, column],
  );
  if (!Number(rows[0].count)) await db.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
}

try {
  await addColumn('users', 'email_verified_at', 'DATETIME NULL AFTER email');
  await addColumn('users', 'marketing_consent', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER email_verified_at');
  await db.query(`
    CREATE TABLE IF NOT EXISTS account_tokens (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      purpose ENUM('email_verification','password_reset') NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      revoked_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_account_tokens_lookup (user_id,purpose,expires_at),
      CONSTRAINT fk_account_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS customer_memberships (
      user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      tier ENUM('DROP_MEMBER','DROP_PLUS','DROP_VIP') NOT NULL DEFAULT 'DROP_MEMBER',
      points INT UNSIGNED NOT NULL DEFAULT 0,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS customer_referrals (
      user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      referral_code VARCHAR(24) NOT NULL UNIQUE,
      referred_by_user_id BIGINT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_referral_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_referral_parent FOREIGN KEY (referred_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS customer_rewards (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      order_id CHAR(36) NULL,
      qualifying_amount_crc INT UNSIGNED NOT NULL,
      qualifying_product_key VARCHAR(180) NOT NULL,
      status ENUM('QUALIFYING','COUNTED','REWARDED','REVERSED') NOT NULL DEFAULT 'QUALIFYING',
      counted_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_reward_order (user_id,order_id),
      CONSTRAINT fk_reward_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_reward_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS customer_coupons (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      code VARCHAR(32) NOT NULL UNIQUE,
      amount_crc INT UNSIGNED NOT NULL,
      minimum_purchase_crc INT UNSIGNED NOT NULL DEFAULT 25000,
      status ENUM('AVAILABLE','RESERVED','REDEEMED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'AVAILABLE',
      expires_at DATETIME NOT NULL,
      redeemed_order_id CHAR(36) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_coupon_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_coupon_order FOREIGN KEY (redeemed_order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS customer_favorites (
      user_id BIGINT UNSIGNED NOT NULL,
      product_id VARCHAR(120) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id,product_id),
      CONSTRAINT fk_favorite_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_favorite_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS customer_notifications (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      type VARCHAR(60) NOT NULL,
      title VARCHAR(180) NOT NULL,
      body VARCHAR(600) NOT NULL,
      read_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_customer_notifications (user_id,read_at,created_at),
      CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  console.log('Customer ecosystem migration completed.');
} finally {
  await db.end();
}
