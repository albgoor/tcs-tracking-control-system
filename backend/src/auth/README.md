## Auth / RBAC (Slice 1)

### Roles
| Role | Create Users | Manage Companies | Manage Vehicles | Create Requests | Approve | Queue Join | Final Confirm | Override |
|------|--------------|------------------|-----------------|-----------------|---------|------------|---------------|----------|
| ADMIN | Y | Y | Y | Y | Y | Y | Y | Y |
| CONTROLLER | N | R | R | Y | Y* | N | Y | Y |
| SUPERVISOR | N | Y | Y | N | Y | N | Y | Y |
| LOGISTICS_OPERATOR | N | R | R | N | N | N | Queue operations | N |
| TRANSPORT_COMPANY | N | R | Y (own company) | Y (own) | N | N | N | N |
| DRIVER | N | N | N | N (assigned cases only) | N | N | N | N |
| INDIVIDUAL_CARRIER | N | N | Y (own) | N (queue cases only) | N | Y | N | N |

\* Hazardous loads require SUPERVISOR.

### Notes
- `DRIVER` is company-employed (`companyId` required) and may be selected on COMPANY allocation lines only.
- `INDIVIDUAL_CARRIER` is an owner-operator (`companyId` forbidden), owns vehicles via `Vehicle.ownerUserId`, and participates in `AllocationSource.INDIVIDUAL` queue slots.
- `LOGISTICS_OPERATOR` is an operational reader and queue/document operator; it is not an authority role and cannot approve permits or cases.
- Workspace APIs are role-split: transport companies use `/companies/me`, employed drivers use `/drivers/me`, and owner-operators use `/individual-carriers/me`.

### Tokens
- Access JWT (short-lived)
- Refresh JWT stored hashed in `RefreshToken` table and rotated on refresh
