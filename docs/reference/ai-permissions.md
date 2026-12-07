# AI write permissions

System permissions (assignable in Builder, see
`apps/web/lib/app-config/system-permissions.ts` and
`BuilderPublishContextService`):

| Permission | Meaning |
| --- | --- |
| `ai.write.propose` | Create and list AI write proposals in an app |
| `ai.write.create` | Confirm a create proposal (plus the domain create permission) |
| `ai.write.update` | Confirm an update proposal (plus the domain update permission) |
| `ai.write.delete` | Confirm a soft-delete proposal (plus the domain delete permission; second approver required) |
| `ai.write.receive` | Confirm a receipt proposal (plus `erp.inventory.receipts.receive`; second approver required) |
| `ai.write.approve` | Approve / reject another member's pending proposal |
| `ai.write.restore` | Undo / restore an executed proposal |

Domain permissions re-checked at execution (dual permission):

| Tool | Domain permission |
| --- | --- |
| `materials.create` | `erp.materials.materials.create` |
| `materials.update_note` | `erp.materials.materials.update_note` |
| `materials.soft_delete` | `erp.materials.materials.delete` |
| `customers.create` | `crm.customers.customers.create` |
| `customers.soft_delete` | `crm.customers.customers.delete` |
| `contacts.create` | `crm.customers.contacts.create_contact` |
| `opportunities.create` | `crm.opportunities.opportunities.create` |
| `opportunities.advance` | `crm.opportunities.opportunities.advance` |
| `employees.update` | `hr.employees.employees.update` |
| `purchase_requests.create_draft` | `erp.purchase_requests.requests.create` |
| `receipts.receive` | `erp.inventory.receipts.receive` |
| `attendance.create_request` | `hr.attendance.requests.create_self` |
| `payroll.create_period` | `hr.payroll.periods.create` |
| `payroll.compute_run` | `hr.payroll.runs.compute` |

New domain permissions added by this change (catalog + module
registry): `erp.materials.materials.delete`,
`erp.materials.materials.restore`, `crm.customers.customers.delete`,
`crm.customers.customers.restore`. The restore domain permissions are
registered for role assignment; the executor's restore path is gated
by `ai.write.restore` and the creator's own membership.
