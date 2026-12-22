import { STAFF_FIELDS } from "@handijitcom/domain-employee";
import { defineRecord } from "@handijitcom/engine-kit";

/** Personel (`staff.employee`): the people a lead, an opportunity or an activity is given to. */
const EMPLOYEE = defineRecord({
  id: "employee",
  module: "staff",
  class: "main",
  channel: "staff.employee",
  terms: { one: "staff", many: "staff.plural" },
  fields: {
    name: STAFF_FIELDS.name,
    title: STAFF_FIELDS.title,
    phone: STAFF_FIELDS.phone,
    email: { kind: "email", label: "E-posta" },
    hired_on: STAFF_FIELDS.hired_on,
    left_on: { ...STAFF_FIELDS.left_on, readOnly: true },
    active: { ...STAFF_FIELDS.active, readOnly: true },
    note: STAFF_FIELDS.note,
  },
  title: "name",
  list: {
    columns: [
      { field: "name" },
      { field: "title", sortable: false },
      { field: "phone", sortable: false },
      { field: "active", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: [
      { id: "active", label: "Çalışıyor", field: "active", kind: "boolean" },
    ],
  },
  import: false,
  export: { columns: ["name", "title", "phone", "email", "active"] },
  print: false,
});

export { EMPLOYEE };
