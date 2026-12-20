export default function Price({ amount }: { amount: string }) @{
  <p class="price">
    <span class="amount" data-veriss="max-length: 12">{amount}</span>
    <style>.price { display: flex; }</style>
  </p>
}
