-- Seed sample comments for /news/iso-2026 so /admin/comments and the
-- public CommentSection both have something to render.

DELETE FROM comments;

INSERT INTO comments (post_slug, author_email, content, status) VALUES
  ('iso-2026', 'alice@example.com',
   'Congratulations on the recertification — clean audits 9 years running is impressive.',
   'approved');

INSERT INTO comments (post_slug, author_email, content, status) VALUES
  ('iso-2026', 'bob@example.com',
   'Does this cover the new Wenzhou facility too, or only the original site?',
   'approved');

INSERT INTO comments (post_slug, author_email, content, status) VALUES
  ('iso-2026', 'visitor@guest.io',
   'Hi, planning to source pumps Q3, would love a brochure.',
   'pending');

INSERT INTO comments (post_slug, author_email, content, status) VALUES
  ('iso-2026', 'spam@nope.ru',
   'Buy cheap watches >>> http://spam.example',
   'spam');
