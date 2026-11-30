import { useUploadRuntime } from "../hooks/useUploadRuntime";

export function UploadRuntime({ notifyOnStored = true }: { notifyOnStored?: boolean }) {
  useUploadRuntime(notifyOnStored);
  return null;
}
