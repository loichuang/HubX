import styles from "./Switch.module.css";

// A switch between a few choices, shared by the widgets: the selected one is the lit one.
export function Switch<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <span className={styles.switch}>
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          className={option.value === value ? styles.on : ""}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}
