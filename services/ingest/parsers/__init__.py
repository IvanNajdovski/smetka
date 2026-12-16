class UnreadableStoreFile(Exception):
    """A store's archived file isn't a price list at all (an empty body, an
    error page where JSON was expected). parse.py skips that store for the
    day without counting it as read, so its listings' price spans carry on
    instead of ending, and the rest of the chain still parses."""
