ALTER TABLE posts ADD COLUMN suspended_at TIMESTAMPTZ(3), ADD COLUMN suspended_by UUID, ADD COLUMN suspension_reason VARCHAR(1000);
CREATE INDEX posts_suspended_at_created_at_id_idx ON posts(suspended_at, created_at, id);
CREATE TABLE admin_audit_logs (
    id UUID PRIMARY KEY, actor_id UUID NOT NULL, target_id UUID NOT NULL,
    target_type VARCHAR(20) NOT NULL, action VARCHAR(40) NOT NULL, reason VARCHAR(1000),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX admin_audit_logs_created_at_id_idx ON admin_audit_logs(created_at, id);
CREATE INDEX admin_audit_logs_target_id_created_at_idx ON admin_audit_logs(target_id, created_at);
