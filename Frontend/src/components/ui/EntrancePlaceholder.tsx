import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { PageDataPlaceholder } from "./PageDataPlaceholder";
import "./entrance-placeholder.css";

export function EntrancePlaceholder({ show, enabled, delay }: {
  show: boolean;
  enabled: boolean;
  delay: number;
}) {
  const [visible, setVisible] = useState(show && enabled);
  useEffect(() => {
    if (!enabled) setVisible(false);
  }, [enabled]);
  if (!visible || !enabled || !show) return null;

  return <motion.span className="entrance-placeholder" aria-hidden="true"
    initial={{ opacity: 1 }} animate={{ opacity: 0 }}
    transition={{ duration: .24, delay, ease: "easeOut" }}
    onAnimationComplete={() => setVisible(false)}>
    <PageDataPlaceholder layout="users" count={1} label="" showImmediately />
  </motion.span>;
}
