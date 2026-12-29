-- 007_widget_previous_output.sql — what a widget showed before the AI last
-- delivered new content to it, so the delivery can be taken back. NULL until
-- something is delivered over content. Set by deliverWidgetOutput, swapped
-- with the current content by restorePreviousOutput.

ALTER TABLE dashboard_widgets ADD COLUMN previous_output TEXT;
