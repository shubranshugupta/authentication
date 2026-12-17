# Checking AuthCore tokens in your API

Your own APIs can accept the access tokens AuthCore gives out. They check each token themselves, with AuthCore's public keys. They need no secret of AuthCore's, and they don't call AuthCore for each request.

This page is for the developers of those APIs.

## Contents

- [What a token is](#what-a-token-is)
- [What AuthCore needs](#what-authcore-needs)
- [What your API checks](#what-your-api-checks)
- [Examples](#examples): [Spring Boot](#spring-boot), [Node](#node), [Python](#python), [Go](#go), [.NET](#net)
- [Logging out, locking and other changes](#logging-out-locking-and-other-changes)
- [Replacing a signing key](#replacing-a-signing-key)

## What a token is

A JWT, signed with RS256 by one of AuthCore's RSA keys. Its header names the key (`kid`). Your client sends it as `Authorization: Bearer <token>`.

| Claim | What it is |
|---|---|
| `iss` | The issuer: AuthCore's `PUBLIC_URL`, e.g. `https://auth.example.com` |
| `aud` | The audiences: every name in AuthCore's `JWT_AUDIENCE`, as a list |
| `sub` | The user's id: a UUID that never changes. Use it, not the email, to link your data to the user: an email can change, and can belong to someone else later |
| `email` | The user's email |
| `email_verified` | Whether they confirmed it. Always `true` today: unverified users can't log in |
| `name` | Their first and last name |
| `roles` | `["USER"]` or `["ADMIN"]` |
| `iat`, `exp` | When it was issued, and when it expires: 15 minutes later by default |
| `jti` | The token's own id |
| `sid`, `ver` | AuthCore's own: the session, and the user's token version. Ignore them |

AuthCore publishes, at standard addresses:

- `PUBLIC_URL/.well-known/jwks.json`: the public keys (a JWK Set);
- `PUBLIC_URL/.well-known/openid-configuration`: the issuer, and where the keys are. A library given only the issuer finds the keys through it.

AuthCore isn't a full OpenID Connect provider: it issues no ID tokens, and has no authorization endpoint.

## What AuthCore needs

| Setting | What to set |
|---|---|
| `PUBLIC_URL` | Where AuthCore's API is reachable, e.g. `https://auth.example.com`. It becomes the tokens' issuer. Choose it once: changing it makes every token invalid, and every API that checks them must be told. |
| `JWT_AUDIENCE` | One or more names, separated by commas, e.g. `orders-api,billing-api`. Every token names all of them: a token one of your APIs accepts, the others accept too. Use the audience to keep environments apart (staging tokens aren't accepted in production), not to split tokens between APIs. |
| `JWT_SIGNING_KEYS` | The PEM files with the private keys. See the [backend's README](../backend/README.md#signing-keys). |

## What your API checks

1. **The signature,** with the key from the key set that the token's `kid` names. Allow RS256 only.
2. **The issuer:** `iss` equals `PUBLIC_URL`, character for character.
3. **The audience:** `aud` contains your API's name.
4. **The expiry:** `exp` is in the future.

Every library below does all four once it's told the issuer and the audience. They keep the keys, and fetch them again when a token names a key they don't have.

## Examples

Each one accepts tokens for the audience `orders-api` from `https://auth.example.com`, and lets only admins into the admin routes. Replace both with yours.

### Spring Boot

Add `spring-boot-starter-oauth2-resource-server`, then in `application.yml`:

```yaml
spring:
  security:
    oauth2:
      resourceserver:
        jwt:
          issuer-uri: https://auth.example.com
          audiences: orders-api
```

That checks all four. To use AuthCore's roles, as `hasRole("ADMIN")`:

```java
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
            .authorizeHttpRequests(requests -> requests
                    .requestMatchers("/admin/**").hasRole("ADMIN")
                    .anyRequest().authenticated())
            .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.jwtAuthenticationConverter(authCoreRoles())))
            .build();
}

/** AuthCore's "roles" claim, ["ADMIN"], as Spring's authority ROLE_ADMIN. */
private static JwtAuthenticationConverter authCoreRoles() {
    JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
    roles.setAuthoritiesClaimName("roles");
    roles.setAuthorityPrefix("ROLE_");
    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(roles);
    return converter;
}
```

In a controller, the token is the principal:

```java
@GetMapping("/me")
Map<String, Object> me(@AuthenticationPrincipal Jwt token) {
    return Map.of("id", token.getSubject(), "email", token.getClaimAsString("email"));
}
```

### Node

With [`jose`](https://github.com/panva/jose) (`npm install jose`):

```js
import { createRemoteJWKSet, jwtVerify } from 'jose'

const issuer = 'https://auth.example.com'
const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))

/** The token's claims. Throws for a refused token: answer 401. */
export async function check(authorization) {
  const token = authorization?.replace(/^Bearer /, '')
  const { payload } = await jwtVerify(token, keys, { issuer, audience: 'orders-api', algorithms: ['RS256'] })
  return payload // payload.sub, payload.email, payload.roles, ...
}
```

[`examples/node-api/`](../examples/node-api/) is a whole small API built this way. CI runs it against a real AuthCore, and checks that it refuses tampered, forged and expired tokens.

### Python

With [PyJWT](https://pyjwt.readthedocs.io/) (`pip install "pyjwt[crypto]"`):

```python
import jwt

ISSUER = "https://auth.example.com"
keys = jwt.PyJWKClient(f"{ISSUER}/.well-known/jwks.json")


def check(authorization: str) -> dict:
    """The token's claims. Raises jwt.PyJWTError for a refused token: answer 401."""
    token = authorization.removeprefix("Bearer ")
    key = keys.get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        key.key,
        algorithms=["RS256"],
        issuer=ISSUER,
        audience="orders-api",
        options={"require": ["exp", "iss", "aud", "sub"]},
    )
```

The roles are in `claims["roles"]`.

### Go

With [`golang-jwt/jwt`](https://github.com/golang-jwt/jwt) and [`keyfunc`](https://github.com/MicahParks/keyfunc):

```go
import (
	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

const issuer = "https://auth.example.com"

type Claims struct {
	Email string   `json:"email"`
	Name  string   `json:"name"`
	Roles []string `json:"roles"`
	jwt.RegisteredClaims
}

// Fetches the keys, keeps them up to date, and fetches again for a key it doesn't know.
var keys, _ = keyfunc.NewDefault([]string{issuer + "/.well-known/jwks.json"})

// check returns the token's claims, or an error for a refused token: answer 401.
func check(token string) (*Claims, error) {
	claims := &Claims{}
	_, err := jwt.ParseWithClaims(token, claims, keys.Keyfunc,
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithIssuer(issuer),
		jwt.WithAudience("orders-api"),
		jwt.WithExpirationRequired())
	return claims, err
}
```

Handle the error from `keyfunc.NewDefault` in real code: it fails if AuthCore can't be reached at startup.

### .NET

With `Microsoft.AspNetCore.Authentication.JwtBearer`:

```csharp
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = "https://auth.example.com"; // finds the keys through it
        options.Audience = "orders-api";
        options.MapInboundClaims = false; // keep "sub", "email" and "roles" as they are
        options.TokenValidationParameters.RoleClaimType = "roles";
        options.TokenValidationParameters.NameClaimType = "name";
        options.TokenValidationParameters.ValidAlgorithms = ["RS256"];
    });
builder.Services.AddAuthorization();

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/me", (ClaimsPrincipal user) => new { id = user.FindFirstValue("sub") }).RequireAuthorization();
app.MapGet("/admin", () => "Hello, admin.").RequireAuthorization(policy => policy.RequireRole("ADMIN"));
```

`.NET` needs `Authority` to be HTTPS. For `http://localhost` in development, add `options.RequireHttpsMetadata = false`.

## Logging out, locking and other changes

A token can't be called back once it's given out. Your API accepts it until it expires, even if, in the meantime:

- the user logged out, or out of every device;
- they changed or reset their password;
- an admin locked the account, or took away the admin role;
- they changed their email or name: the token still has the old ones.

So each of these reaches your API at the latest one token lifetime later: 15 minutes by default. AuthCore itself checks every request against its database, so these take effect there at once.

If 15 minutes is too long for you, shorten `auth.lifetimes.access-token` in AuthCore (e.g. `AUTH_LIFETIMES_ACCESSTOKEN=5m`). Clients then refresh their tokens more often. A way for your API to ask AuthCore about a token may come in a later version.

## Replacing a signing key

Your API needs no change when AuthCore's key is replaced. The steps are in the [backend's README](../backend/README.md#signing-keys).
