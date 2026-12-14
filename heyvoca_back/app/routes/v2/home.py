from uuid import UUID

from flask import g

from app.routes.v2 import v2_bp, auth_required
from app.services.v2.home import build_home
from app.services.v2.responses import ok


@v2_bp.route('/home', methods=['GET'])
@auth_required
def home():
    return ok(build_home(UUID(g.user_id)))
