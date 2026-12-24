import { Alert, Button, Form, Input } from "antd";
import { useState } from "react";
import { api, errorText } from "../api";

export default function Login({ onSignedIn }: { onSignedIn: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit({ email, password }: { email: string; password: string }) {
    setBusy(true);
    setError("");
    try {
      await api.login(email, password);
      onSignedIn();
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col bg-forest-deep text-ivory">
        <div className="flex flex-1 flex-col justify-between gap-8 px-6 py-8 lg:px-12 lg:py-12">
          <p className="text-[17px] font-bold">
            Gebeya AI <span className="ml-1 text-sm font-medium opacity-80" lang="am">ገበያ</span>
          </p>
          <div className="max-w-md">
            <p className="text-2xl leading-snug font-semibold text-balance lg:text-3xl">Your shop answers customers, even when you are busy.</p>
            <p className="mt-3 opacity-85">
              The AI agent replies from your own catalogue and policies. Prices, stock and orders stay your decision.
            </p>
          </div>
        </div>
        <div className="tibeb" />
      </div>
      <main className="flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold">Seller sign in</h1>
          <Form layout="vertical" requiredMark={false} onFinish={submit} className="mt-6">
            <Form.Item label="Email" name="email" rules={[{ required: true, message: "Enter your email" }]}>
              <Input type="email" autoComplete="username" />
            </Form.Item>
            <Form.Item label="Password" name="password" rules={[{ required: true, message: "Enter your password" }]}>
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Button type="primary" htmlType="submit" block loading={busy}>
              Sign in
            </Button>
          </Form>
        </div>
      </main>
    </div>
  );
}
