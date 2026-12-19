import styles from './Toast.module.css';

export default function Toast(props: { message: string; dark: boolean }) {
  return (
    <div class={styles.toast} classList={{ [styles.dark]: props.dark }} role="status">
      <p>{props.message}</p>
    </div>
  );
}
