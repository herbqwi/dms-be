-- Remove subscription and notifications permissions from the system
-- These features will be accessible to all authenticated users without permission checks

-- First, delete from member_permission (custom member overrides)
DELETE FROM member_permission WHERE permission_id IN (
  SELECT id FROM permission WHERE resource IN ('subscription', 'notifications')
);

-- Then, delete from role_permission (role-based assignments)
DELETE FROM role_permission WHERE permission_id IN (
  SELECT id FROM permission WHERE resource IN ('subscription', 'notifications')
);

-- Finally, delete the permissions themselves
DELETE FROM permission WHERE resource IN ('subscription', 'notifications');
