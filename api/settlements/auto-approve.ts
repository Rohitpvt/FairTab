import { withAuth, createHandlerContext } from "../_lib/middleware.js";
import { handleAutoApproveGroupSettlements } from "../../functions/src/settlementOperations.js";

export default withAuth(async (req, _res, context) => {
  return handleAutoApproveGroupSettlements(req.body, createHandlerContext(context.uid, context.token));
});
