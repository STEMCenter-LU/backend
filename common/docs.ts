import { type Service, ServiceRouter } from "@common/service.ts";

const SWAGGER_UI = "https://unpkg.com/swagger-ui-dist@5.17.14";

// <prefix>/openapi.json and Swagger UI at <prefix>/docs
export class DocsRouter extends ServiceRouter {
    constructor(service: Service, prefix: string, spec: object) {
        super(service, prefix);

        this.router.get("/openapi.json", (ctx) => {
            ctx.response.body = spec;
        });

        this.router.get("/docs", (ctx) => {
            ctx.response.type = "text/html";
            ctx.response.body = `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${service.name} service API</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css">
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="${SWAGGER_UI}/swagger-ui-bundle.js"></script>
    <script>
        SwaggerUIBundle({ url: "${prefix}/openapi.json", dom_id: "#swagger-ui", persistAuthorization: true });
    </script>
</body>
</html>`;
        });
    }
}
