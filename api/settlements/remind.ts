import { withAuth, createHandlerContext } from "../_lib/middleware.js";
import { handleRemindSettlement } from "../../functions/src/settlementOperations.js";

export default withAuth(async (req, _res, context) => {
  return handleRemindSettlement(req.body, createHandlerContext(context.uid, context.token));
});
