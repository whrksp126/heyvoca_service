from app.services.v2 import support as svc


def test_reply_push_counts_and_never_raises(monkeypatch):
    import app.routes.fcm as fcm
    sent, dropped = [], []

    def send(title, body, token, data=None):
        if token == 'dead':
            raise fcm.messaging.UnregisteredError('gone')
        if token == 'err':
            raise RuntimeError('일시 오류')
        sent.append((token, data['type'], data['inquiry_id']))

    monkeypatch.setattr(fcm, 'send_push_notification', send)
    monkeypatch.setattr(fcm, '_delete_token', dropped.append)
    monkeypatch.setattr(svc, '_push_tokens', lambda uid: ['a', 'dead', 'err', 'b'])
    assert svc.push_reply('u', 7) == {'devices': 4, 'sent': 2}
    assert sent == [('a', 'support_reply', 7), ('b', 'support_reply', 7)] and dropped == ['dead']
    monkeypatch.setattr(svc, '_push_tokens', lambda uid: [])
    assert svc.push_reply('u', 7) == {'devices': 0, 'sent': 0}
