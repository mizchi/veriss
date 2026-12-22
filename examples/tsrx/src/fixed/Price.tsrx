export default function Price({ amount }: { amount: string }) @{
  <>
    <p class="price">
      <span class="amount" data-veriss="max-length: 12">{amount}</span>
    </p>
    <style>.price { display: flex; }</style>
  </>
}
