import { Service } from "@common/service.ts";
import { GroupChatRouter } from "@service/chat/route/groupchat.ts";

const service = new Service("Chat", Deno.env.get("MONGO_CONNECTION"));

service.register(new GroupChatRouter());
service.serve();