import { useEffect, useState } from "react";
import { Button, Input, Modal, Select, Space, Table, Tabs, Tag } from "antd";
import useCustomMessage from "../../hooks/useCustomMessage";
import LetterForm from "./LetterForm";
import { api, errorText, downloadPdf } from "./api";

const STATUS_COLOR = { draft: "default", pending: "gold", approved: "green", rejected: "red" };

const Letters = () => {
  const { error, success, contextHolder } = useCustomMessage();
  const [me, setMe] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [letters, setLetters] = useState([]);
  const [editing, setEditing] = useState(null); // null | "new" | letter
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [audit, setAudit] = useState(null);
  const [decision, setDecision] = useState(null); // { letter, action }
  const [note, setNote] = useState("");
  const [users, setUsers] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const isAdmin = me?.roles?.includes("admin");
  const canCreate = me?.permissions?.includes("letters:create");

  const load = async () => {
    try {
      const [meRes, tRes] = await Promise.all([api.get("/admin/me"), api.get("/letters/templates")]);
      setMe(meRes.data);
      setTemplates(tRes.data);
      const [lRes, nRes] = await Promise.all([
        api.get("/letters").catch(() => ({ data: [] })),
        api.get("/letters/notifications"),
      ]);
      setLetters(lRes.data);
      setNotifications(nRes.data);
      if (meRes.data.roles.includes("admin")) setUsers((await api.get("/admin/users")).data);
    } catch (err) {
      error(err?.response?.status === 401 ? "Please log in" : errorText(err));
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (fn, done) => {
    try {
      await fn();
      if (done) success(done);
      await load();
    } catch (err) {
      error(errorText(err));
    }
  };

  const save = async (body) => {
    setSaving(true);
    await run(async () => {
      if (editing === "new") await api.post("/letters", body);
      else await api.patch(`/letters/${editing.id}`, { fields: body.fields, recipientEmail: body.recipientEmail });
      setEditing(null);
    }, "Draft saved");
    setSaving(false);
  };

  const showPreview = (letter) =>
    run(async () => setPreview((await api.get(`/letters/${letter.id}/preview`)).data));

  const showAudit = (letter) =>
    run(async () => setAudit((await api.get(`/letters/${letter.id}/audit`)).data));

  const decide = () =>
    run(async () => {
      await api.post(`/letters/${decision.letter.id}/${decision.action}`, { note });
      setDecision(null);
      setNote("");
    }, decision.action === "approve" ? "Approved" : "Rejected");

  const isMine = (l) => !l.createdByAgent && l.createdById === me?.id;

  const columns = [
    { title: "#", dataIndex: "id" },
    { title: "Letter", dataIndex: "title" },
    { title: "For", render: (_, l) => l.fields.fullName },
    { title: "Status", dataIndex: "status", render: (s) => <Tag color={STATUS_COLOR[s]}>{s}</Tag> },
    { title: "Ref", dataIndex: "reference" },
    { title: "Note", dataIndex: "decisionNote", responsive: ["md"] },
    {
      title: "Actions",
      render: (_, l) => (
        <Space wrap>
          {(isMine(l) || isAdmin) && <Button size="small" onClick={() => showPreview(l)}>Preview</Button>}
          {isMine(l) && ["draft", "rejected"].includes(l.status) && (
            <>
              <Button size="small" onClick={() => setEditing(l)}>Edit</Button>
              <Button size="small" type="primary" onClick={() => run(() => api.post(`/letters/${l.id}/submit`), "Sent for approval")}>
                Send for approval
              </Button>
            </>
          )}
          {isAdmin && l.status === "pending" && (
            <>
              <Button size="small" type="primary" onClick={() => setDecision({ letter: l, action: "approve" })}>Approve</Button>
              <Button size="small" danger onClick={() => setDecision({ letter: l, action: "reject" })}>Reject</Button>
            </>
          )}
          {l.status === "approved" && (
            <Button size="small" onClick={() => run(() => downloadPdf(l))}>Download PDF</Button>
          )}
          {(isMine(l) || isAdmin) && <Button size="small" type="link" onClick={() => showAudit(l)}>History</Button>}
        </Space>
      ),
    },
  ];

  const lettersTab = (
    <div className="flex flex-col gap-4">
      {canCreate && !editing && (
        <div><Button type="primary" onClick={() => setEditing("new")}>New letter</Button></div>
      )}
      {editing && (
        <div className="border rounded p-4">
          <LetterForm templates={templates} letter={editing === "new" ? null : editing} onSave={save} saving={saving} />
          <Button className="mt-2" onClick={() => setEditing(null)}>Cancel</Button>
        </div>
      )}
      <Table rowKey="id" size="small" columns={columns} dataSource={letters} scroll={{ x: true }} />
    </div>
  );

  const rolesTab = (
    <Table
      rowKey="id"
      size="small"
      dataSource={users}
      columns={[
        { title: "Name", dataIndex: "name" },
        { title: "Email", dataIndex: "email" },
        {
          title: "Roles",
          render: (_, u) =>
            u.roles.includes("admin") ? (
              <Tag color="blue">admin</Tag>
            ) : (
              <Select
                mode="multiple"
                className="min-w-[200px]"
                value={u.roles}
                options={[{ value: "staff" }, { value: "intern" }]}
                onChange={(roles) => run(() => api.put(`/admin/users/${u.id}/roles`, { roles }), "Roles saved")}
              />
            ),
        },
      ]}
    />
  );

  const unread = notifications.filter((n) => !n.readAt);
  const notificationsTab = (
    <ul className="flex flex-col gap-2">
      {notifications.length === 0 && <li>No notifications.</li>}
      {notifications.map((n) => (
        <li key={n.id} className={n.readAt ? "text-gray-500" : "font-semibold"}>
          {n.message}{" "}
          {!n.readAt && (
            <Button size="small" type="link" onClick={() => run(() => api.post(`/letters/notifications/${n.id}/read`))}>
              Mark read
            </Button>
          )}
        </li>
      ))}
    </ul>
  );

  const items = [
    { key: "letters", label: isAdmin ? "All letters" : "My letters", children: lettersTab },
    { key: "notifications", label: `Notifications${unread.length ? ` (${unread.length})` : ""}`, children: notificationsTab },
  ];
  if (isAdmin) items.push({ key: "roles", label: "Roles", children: rolesTab });

  return (
    <div className="p-4 md:p-8 w-full">
      {contextHolder}
      <h1 className="text-2xl font-bold mb-4">Letters</h1>
      {me && <Tabs items={items} />}
      <Modal open={Boolean(preview)} onCancel={() => setPreview(null)} footer={null} width={860} title="Preview (not signed)">
        <iframe title="Letter preview" sandbox="" srcDoc={preview || ""} className="w-full h-[75vh] border" />
      </Modal>
      <Modal open={Boolean(audit)} onCancel={() => setAudit(null)} footer={null} title="History">
        <ul>
          {(audit || []).map((e, i) => (
            <li key={i}>
              {new Date(e.at).toLocaleString()}: {e.action} by {e.actorKind === "agent" ? "agent" : `user #${e.actorUserId}`}
              {e.note ? ` (${e.note})` : ""}
            </li>
          ))}
        </ul>
      </Modal>
      <Modal
        open={Boolean(decision)}
        onCancel={() => setDecision(null)}
        onOk={decide}
        okText={decision?.action === "approve" ? "Approve" : "Reject"}
        okButtonProps={{ danger: decision?.action === "reject", disabled: decision?.action === "reject" && !note.trim() }}
        title={decision?.action === "approve" ? "Approve this letter?" : "Reject this letter"}
      >
        <p className="mb-2">
          {decision?.action === "approve"
            ? "Approving signs the letter and gives it a reference number. Note (optional):"
            : "Tell the author what to change:"}
        </p>
        <Input.TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
};

export default Letters;
