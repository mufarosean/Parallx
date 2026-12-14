title: Rows
<ul id="list"></ul>
<script>
async function draw() {
  const rows = await parallx.data.rows();
  list.replaceChildren(...rows.map((row) => {
    const item = document.createElement('li');
    item.textContent = row.title || 'Untitled';
    return item;
  }));
}
parallx.data.onChange(draw);
draw();
</script>
