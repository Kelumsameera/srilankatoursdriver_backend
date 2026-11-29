"use client";
import type { ComponentProps } from "react";
import { Modal } from "./ui";
export function Drawer(props: Omit<ComponentProps<typeof Modal>, "wide" | "drawer">) {
  return <Modal {...props} drawer />;
}
