-- A plan is named after its photo, without the file's ending: a plan made from
-- "Evening sea.jpg" is "Evening sea". Plans named before now lose theirs, once
-- (the endings are IMAGE_EXTENSIONS in main.js). A title that is only an
-- ending stays.
UPDATE mo_plans SET title = CASE
    WHEN lower(substr(title, -5)) IN ('.jpeg', '.webp', '.tiff', '.heic', '.heif', '.avif') THEN substr(title, 1, length(title) - 5)
    WHEN lower(substr(title, -4)) IN ('.jpg', '.png', '.gif', '.bmp', '.tif', '.svg', '.ico', '.raw', '.cr2', '.nef', '.arw', '.dng', '.orf', '.rw2', '.pef', '.srw', '.cr3', '.crw', '.nrw', '.raf', '.3fr', '.erf', '.kdc', '.mrw', '.x3f') THEN substr(title, 1, length(title) - 4)
    ELSE title END
  WHERE length(title) > 4 AND title NOT LIKE '.%';
