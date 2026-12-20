select cron.schedule('ob-stage-nfl-previews','*/5 * * * *','select ob_private.queue_nfl_preview()');
