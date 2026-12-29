const {endpoint}=require('../../_lib/scheduleHttp');
const {readSettings,saveSettings}=require('../../_lib/userSettings');
// The signed-in person's app settings; POST {settings} replaces them.
module.exports=endpoint(['GET','POST'],async(req,ctx,uid)=>req.method==='GET'?
  readSettings(ctx.db,ctx.userId,uid):saveSettings(ctx.db,ctx.userId,uid,req.body||{}));
