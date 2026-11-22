import { Service, ServiceRouter } from "@common/service.ts";

// Credit: https://github.com/oakserver/oak/discussions/633
const stringToReadableStream = (orig: string): ReadableStream<any> => {
  return new ReadableStream({
    start (controller) {
        controller.enqueue(new TextEncoder().encode(orig))
        controller.close()
    }})
}

const objectToReadableStream = (obj: any): ReadableStream<any> => {
  return new ReadableStream({
    start (controller) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify(obj)))
        controller.close()
    }})
}

// fake webapi we never serve
export async function createTestClient(name: string, ...routers: ServiceRouter[]) {
    const service = new Service(name, Deno.env.get("MONGO_CONNECTION"));
    service.register(...routers);
    await service.serve("UNIT_TEST");
    return { service, client: new TestClient(service) };
}

export class TestClient {
    public token: string = "";
    public userId: string = "";
    constructor(private service: Service) {}

    async request<T = any>( method: string, path: string, opts: { body?: any; token?: string } = {}) {
        const headers = new Headers({ "Content-Type": "application/json" });
        if (opts.token) headers.set("Authorization", `Bearer ${opts.token}`);

        const res = await this.service.app.handle(
            new Request(`http://localhost${path}`, {
                method,
                headers,
                body: opts.body ? JSON.stringify(opts.body) : undefined,
            })
        );

        return { status: res!.status, body: (await res!.json()) as T };
    }

    get = <T = any>(path: string, token?: string) => this.request<T>("GET", path, { token });
    post = <T = any>(path: string, body?: any, token?: string) => this.request<T>("POST", path, { body, token });
    put = <T = any>(path: string, body?: any, token?: string) => this.request<T>("PUT", path, { body, token });
    delete = <T = any>(path: string, token?: string) => this.request<T>("DELETE", path, { token });
    patch = <T = any>(path: string, body?: any, token?: string) => this.request<T>("PATCH", path, { body, token }); // unnecessary (who uses patch?) but here for completeness

    // helper for tests to get a token lol
    async loginAs(email: string, password: string) {
        const { body } = await this.post<{ token: string; id: string }>("/api/v1/account/auth/login", { email, password });
        this.token = body.token;
        this.userId = body.id;
        return body.token;
    }
}

export { stringToReadableStream, objectToReadableStream }