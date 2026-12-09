// Every request goes through here so a non-2xx answer becomes an error the UI can show.
async function api(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...options.headers },
    });
    if (!response.ok) {
        throw new Error(`${options.method || 'GET'} ${url} returned ${response.status}`);
    }
    return response;
}

function App() {
    const { Container, Row, Col } = ReactBootstrap;
    return (
        <Container>
            <Row>
                <Col md={{ offset: 3, span: 6 }}>
                    <TaskListCard />
                </Col>
            </Row>
        </Container>
    );
}

function TaskListCard() {
    const [items, setItems] = React.useState(null);
    const [error, setError] = React.useState('');

    React.useEffect(() => {
        api('/items')
            .then(r => r.json())
            .then(setItems)
            .catch(() => setError('Could not load items. Refresh the page to try again.'));
    }, []);

    // Functional updates read the latest list, so a slow response cannot overwrite a newer change.
    const onNewItem = React.useCallback(item => {
        setItems(prev => [...prev, item]);
    }, []);

    const onItemUpdate = React.useCallback(item => {
        setItems(prev => prev.map(i => (i.id === item.id ? item : i)));
    }, []);

    const onItemRemoval = React.useCallback(item => {
        setItems(prev => prev.filter(i => i.id !== item.id));
    }, []);

    if (items === null) {
        return error ? (
            <div className="alert alert-danger" role="alert">{error}</div>
        ) : (
            <p className="text-center">Loading...</p>
        );
    }

    return (
        <React.Fragment>
            {error && (
                <div className="alert alert-danger" role="alert">{error}</div>
            )}
            <AddItemForm onNewItem={onNewItem} onError={setError} />
            {items.length === 0 && (
                <p className="text-center">No items yet! Add one above!</p>
            )}
            {items.map(item => (
                <ItemDisplay
                    item={item}
                    key={item.id}
                    onItemUpdate={onItemUpdate}
                    onItemRemoval={onItemRemoval}
                    onError={setError}
                />
            ))}
        </React.Fragment>
    );
}

function AddItemForm({ onNewItem, onError }) {
    const { Form, InputGroup, Button } = ReactBootstrap;

    const [newItem, setNewItem] = React.useState('');
    const [submitting, setSubmitting] = React.useState(false);

    const submitNewItem = e => {
        e.preventDefault();
        const name = newItem.trim();
        if (!name || submitting) return;
        setSubmitting(true);
        api('/items', { method: 'POST', body: JSON.stringify({ name }) })
            .then(r => r.json())
            .then(item => {
                onNewItem(item);
                setNewItem('');
                onError('');
            })
            .catch(() => onError('Could not add the item. Try again.'))
            .finally(() => setSubmitting(false));
    };

    return (
        <Form onSubmit={submitNewItem}>
            <InputGroup className="mb-3">
                <Form.Control
                    value={newItem}
                    onChange={e => setNewItem(e.target.value)}
                    type="text"
                    placeholder="New Item"
                    aria-label="New item name"
                />
                <InputGroup.Append>
                    <Button
                        type="submit"
                        variant="success"
                        disabled={submitting || !newItem.trim()}
                    >
                        {submitting ? 'Adding...' : 'Add Item'}
                    </Button>
                </InputGroup.Append>
            </InputGroup>
        </Form>
    );
}

function ItemDisplay({ item, onItemUpdate, onItemRemoval, onError }) {
    const { Container, Row, Col, Button } = ReactBootstrap;

    // The click handler lives on the button only. The icon inside it is decorative, so a click on the icon
    // reaches the button once and sends one request.
    const toggleCompletion = () => {
        api(`/items/${item.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: item.name, completed: !item.completed }),
        })
            .then(r => r.json())
            .then(updated => {
                onItemUpdate(updated);
                onError('');
            })
            .catch(() => onError('Could not update the item. Try again.'));
    };

    const removeItem = () => {
        api(`/items/${item.id}`, { method: 'DELETE' })
            .then(() => {
                onItemRemoval(item);
                onError('');
            })
            .catch(() => onError('Could not remove the item. Try again.'));
    };

    return (
        <Container fluid className={`item${item.completed ? ' completed' : ''}`}>
            <Row>
                <Col xs={1} className="text-center">
                    <Button
                        className="toggles"
                        size="sm"
                        variant="link"
                        onClick={toggleCompletion}
                        aria-label={
                            item.completed
                                ? `Mark "${item.name}" as incomplete`
                                : `Mark "${item.name}" as complete`
                        }
                    >
                        <i
                            aria-hidden="true"
                            className={`far ${item.completed ? 'fa-check-square' : 'fa-square'}`}
                        />
                    </Button>
                </Col>
                <Col xs={10} className="name">
                    {item.name}
                </Col>
                <Col xs={1} className="text-center remove">
                    <Button
                        size="sm"
                        variant="link"
                        onClick={removeItem}
                        aria-label={`Remove "${item.name}"`}
                    >
                        <i aria-hidden="true" className="fa fa-trash text-danger" />
                    </Button>
                </Col>
            </Row>
        </Container>
    );
}

ReactDOM.render(<App />, document.getElementById('root'));
