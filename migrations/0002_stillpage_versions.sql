-- Earlier bodies of a page, saved while it is edited. Private to the owner: the public page
-- query never reads this table. Rows disappear with their page (and so with the account).
CREATE TABLE stillpage_versions (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  created_at INTEGER NOT NULL, -- when the snapshot was taken
  saved_at INTEGER NOT NULL,   -- when the page was last changed before that
  size INTEGER NOT NULL,       -- bytes in content, plain and links
  content TEXT NOT NULL,
  plain TEXT NOT NULL,
  links TEXT NOT NULL,
  FOREIGN KEY (user_id, page_id) REFERENCES stillpage_pages (user_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX stillpage_versions_page ON stillpage_versions (user_id, page_id, id);
