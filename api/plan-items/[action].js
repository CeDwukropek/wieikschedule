const {route}=require('../_lib/router');
module.exports=route({
  'absence-limit':require('../_routes/plan-items/absence-limit'),
  'absences':require('../_routes/plan-items/absences'),
  'attendance':require('../_routes/plan-items/attendance'),
  'confirm-agent':require('../_routes/plan-items/confirm-agent'),
  'history':require('../_routes/plan-items/history'),
  'invite':require('../_routes/plan-items/invite'),
  'list':require('../_routes/plan-items/list'),
  'preferences':require('../_routes/plan-items/preferences'),
  'redeem':require('../_routes/plan-items/redeem'),
  'remove':require('../_routes/plan-items/remove'),
  'revoke':require('../_routes/plan-items/revoke'),
  'roles':require('../_routes/plan-items/roles'),
  'save':require('../_routes/plan-items/save'),
  'save-preferences':require('../_routes/plan-items/save-preferences'),
  'state':require('../_routes/plan-items/state'),
});
