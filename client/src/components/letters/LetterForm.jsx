/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { Button, DatePicker, Form, Input, InputNumber, Select, Space } from "antd";
import dayjs from "dayjs";

const DATE = "YYYY-MM-DD";

// Form built from the server's template field list (GET /letters/templates).
const LetterForm = ({ templates, letter, onSave, saving }) => {
  const [form] = Form.useForm();
  const [type, setType] = useState(letter?.type || "offer");
  const template = templates.find((t) => t.type === type);

  useEffect(() => {
    const fields = { ...(letter?.fields || {}) };
    for (const f of template?.fields || []) {
      if (f.type === "date" && fields[f.name]) fields[f.name] = dayjs(fields[f.name], DATE);
    }
    form.setFieldsValue({ ...fields, recipientEmail: letter?.recipientEmail });
  }, [letter, template, form]);

  const submit = (values) => {
    const fields = {};
    for (const f of template.fields) {
      const v = values[f.name];
      if (v === undefined || v === null || v === "") continue;
      fields[f.name] = f.type === "date" ? v.format(DATE) : String(v);
    }
    onSave({ type, fields, recipientEmail: values.recipientEmail || null });
  };

  if (!template) return null;
  return (
    <Form form={form} layout="vertical" onFinish={submit} className="max-w-xl">
      {!letter && (
        <Form.Item label="Letter">
          <Select
            value={type}
            onChange={setType}
            options={templates.map((t) => ({ value: t.type, label: t.title }))}
          />
        </Form.Item>
      )}
      {template.fields.map((f) => (
        <Form.Item key={f.name} name={f.name} label={f.label} rules={f.required ? [{ required: true }] : []}>
          {f.type === "date" ? (
            <DatePicker format={DATE} />
          ) : f.type === "choice" ? (
            <Select options={f.options.map((o) => ({ value: o, label: o }))} />
          ) : f.type === "number" ? (
            <InputNumber min={1} className="w-full" />
          ) : f.type === "text" ? (
            <Input.TextArea rows={3} />
          ) : (
            <Input />
          )}
        </Form.Item>
      ))}
      <Form.Item
        name="recipientEmail"
        label="Recipient's email (lets them see and download it once approved)"
        rules={[{ type: "email" }]}
      >
        <Input />
      </Form.Item>
      <Space>
        <Button type="primary" htmlType="submit" loading={saving}>
          Save draft
        </Button>
      </Space>
    </Form>
  );
};

export default LetterForm;
