import styles from './Toast.module.css';

export default function Toast(props: { message: string }) {
  return (
    <div class={styles.toast} role="status">
      <p>{props.message}</p>
    </div>
  );
}
