import { Admin } from "../../../server/admin";

export const GET = () => ({ desk: Admin.get().name });
